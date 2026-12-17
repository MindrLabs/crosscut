import json
import math
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from hardware_decode import rotation, video_stream
from sampling import ANALYSIS_FRAME_RATE

FRAME_SIZE = 640
FEATURE_COUNT = 500
MAXIMUM_DISTANCE = 64
MINIMUM_MATCHES = 20
MINIMUM_INLIER_RATIO = 0.5
FRAME_BYTES = FRAME_SIZE * FRAME_SIZE
THUMBNAIL_SIZE = 32
SHOT_CUT_DIFFERENCE = 40.0


def read_frames(path, start_time, end_time):
    filters = ",".join(
        [
            f"fps={ANALYSIS_FRAME_RATE}",
            f"scale={FRAME_SIZE}:{FRAME_SIZE}"
            ":force_original_aspect_ratio=decrease",
            f"pad={FRAME_SIZE}:{FRAME_SIZE}:(ow-iw)/2:(oh-ih)/2",
            "format=gray",
        ]
    )
    command = [
        "ffmpeg",
        "-v",
        "error",
        "-ss",
        str(start_time),
        "-t",
        str(end_time - start_time),
        "-i",
        path,
        "-an",
        "-vf",
        filters,
        "-f",
        "rawvideo",
        "-",
    ]

    with tempfile.TemporaryFile() as errors:
        with subprocess.Popen(
            command, stdout=subprocess.PIPE, stderr=errors
        ) as process:
            while len(raw := process.stdout.read(FRAME_BYTES)) == FRAME_BYTES:
                yield np.frombuffer(raw, dtype=np.uint8).reshape(
                    FRAME_SIZE, FRAME_SIZE
                )

        if process.returncode:
            errors.seek(0)
            raise subprocess.CalledProcessError(
                process.returncode, command, stderr=errors.read()
            )


def frame_features(detector, frame):
    return detector.detectAndCompute(frame, None)


def feature_motion(previous, current, shape):
    previous_points, previous_features = previous
    current_points, current_features = current

    if previous_features is None or current_features is None:
        return None

    matcher = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
    matches = [
        match
        for match in matcher.match(previous_features, current_features)
        if match.distance < MAXIMUM_DISTANCE
    ]

    if len(matches) < MINIMUM_MATCHES:
        return None

    source = np.float32(
        [previous_points[match.queryIdx].pt for match in matches]
    )
    target = np.float32(
        [current_points[match.trainIdx].pt for match in matches]
    )
    transform, inliers = cv2.estimateAffinePartial2D(
        source, target, method=cv2.RANSAC
    )

    if transform is None or inliers.mean() < MINIMUM_INLIER_RATIO:
        return None

    height, width = shape[:2]
    center = np.array([width / 2, height / 2, 1.0])
    scale = math.hypot(transform[0, 0], transform[1, 0])
    moved = transform @ center - center[:2]
    return math.log(scale), float(moved[0] / width), float(moved[1] / width)


def content_box(stream):
    width = stream["width"]
    height = stream["height"]

    if abs(rotation(stream)) % 180 == 90:
        width, height = height, width

    scale = FRAME_SIZE / max(width, height)
    content_width = round(width * scale)
    content_height = round(height * scale)
    return (
        (FRAME_SIZE - content_width) // 2,
        (FRAME_SIZE - content_height) // 2,
        content_width,
        content_height,
    )


def thumbnail(frame, box):
    x, y, width, height = box
    return cv2.resize(
        frame[y : y + height, x : x + width],
        (THUMBNAIL_SIZE, THUMBNAIL_SIZE),
        interpolation=cv2.INTER_AREA,
    )


def differs(first_thumbnail, second_thumbnail):
    difference = cv2.absdiff(first_thumbnail, second_thumbnail)
    return float(difference.mean()) >= SHOT_CUT_DIFFERENCE


def shot_cut(previous_thumbnail, current_thumbnail, motion):
    return motion is None and differs(previous_thumbnail, current_thumbnail)


def motion_series(path, pieces, start_time, end_time):
    detector = cv2.ORB_create(FEATURE_COUNT)
    samples = []
    shot_cuts = []
    box = content_box(video_stream(path))

    for piece in pieces:
        low = max(start_time, piece["start_time"])
        high = min(end_time, piece["end_time"])

        if high <= low:
            continue

        delay = piece["delay"]
        frames = read_frames(path, low + delay, high + delay)
        previous = None
        previous_thumbnail = None
        pending = None

        for index, frame in enumerate(frames):
            current = frame_features(detector, frame)
            current_thumbnail = thumbnail(frame, box)
            motion = (
                None
                if previous is None
                else feature_motion(previous, current, frame.shape)
            )
            time = low + (index - 0.5) / ANALYSIS_FRAME_RATE
            flashed = False

            if pending is not None:
                pending_time, before_thumbnail = pending
                pending = None

                if differs(before_thumbnail, current_thumbnail):
                    shot_cuts.append(pending_time)
                else:
                    flashed = True

            if (
                not flashed
                and previous is not None
                and shot_cut(previous_thumbnail, current_thumbnail, motion)
            ):
                pending = (time, previous_thumbnail)

            previous = current
            previous_thumbnail = current_thumbnail

            if motion is None:
                continue

            log_scale, shift_x, shift_y = motion
            samples.append(
                {
                    "time": time,
                    "zoom": log_scale * ANALYSIS_FRAME_RATE,
                    "pan_x": shift_x * ANALYSIS_FRAME_RATE,
                    "pan_y": shift_y * ANALYSIS_FRAME_RATE,
                    "pan": math.hypot(shift_x, shift_y) * ANALYSIS_FRAME_RATE,
                }
            )

        if pending is not None:
            shot_cuts.append(pending[0])

    return sorted(samples, key=lambda sample: sample["time"]), sorted(
        shot_cuts
    )


def measure_camera_motion(videos, tracks, start_time, end_time):
    cameras = list(zip(videos, tracks, strict=True))

    with ThreadPoolExecutor(max_workers=max(1, len(cameras))) as executor:
        return list(
            executor.map(
                lambda camera: motion_series(
                    camera[0], camera[1], start_time, end_time
                ),
                cameras,
            )
        )


def main():
    cv2.setNumThreads(1)
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    series = measure_camera_motion(
        values["videos"],
        values["tracks"],
        values["start_time"],
        values["end_time"],
    )
    sys.stdout.write(
        json.dumps(
            {
                "motion": [samples for samples, _ in series],
                "shot_cuts": [shot_cuts for _, shot_cuts in series],
            }
        )
    )


if __name__ == "__main__":
    main()
