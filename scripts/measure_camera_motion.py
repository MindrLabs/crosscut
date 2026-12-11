import json
import math
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from sampling import ANALYSIS_FRAME_RATE

FRAME_SIZE = 640
FEATURE_COUNT = 500
MAXIMUM_DISTANCE = 64
MINIMUM_MATCHES = 20
MINIMUM_INLIER_RATIO = 0.5
FRAME_BYTES = FRAME_SIZE * FRAME_SIZE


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
    return math.log(scale), float(math.hypot(moved[0], moved[1]) / width)


def motion_series(path, pieces, start_time, end_time):
    detector = cv2.ORB_create(FEATURE_COUNT)
    samples = []

    for piece in pieces:
        low = max(start_time, piece["start_time"])
        high = min(end_time, piece["end_time"])

        if high <= low:
            continue

        delay = piece["delay"]
        frames = read_frames(path, low + delay, high + delay)
        previous = None

        for index, frame in enumerate(frames):
            current = frame_features(detector, frame)
            motion = (
                None
                if previous is None
                else feature_motion(previous, current, frame.shape)
            )
            previous = current

            if motion is None:
                continue

            log_scale, shift = motion
            samples.append(
                {
                    "time": low + (index - 0.5) / ANALYSIS_FRAME_RATE,
                    "zoom": log_scale * ANALYSIS_FRAME_RATE,
                    "pan": shift * ANALYSIS_FRAME_RATE,
                }
            )

    return sorted(samples, key=lambda sample: sample["time"])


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
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    motion = measure_camera_motion(
        values["videos"],
        values["tracks"],
        values["start_time"],
        values["end_time"],
    )
    sys.stdout.write(json.dumps({"motion": motion}))


if __name__ == "__main__":
    main()
