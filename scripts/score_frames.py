import json
import shutil
import sys
from pathlib import Path

import cv2
import numpy as np
from faces import area, largest, most_similar
from PIL import Image
from sampling import ANALYSIS_FRAME_RATE

FULL_AREA_RATIO = 0.15
SHARPNESS_SATURATION = 1000.0
LANDMARK_LAYOUTS = {
    106: (range(33, 43), range(87, 97), 86),
    5: (range(0, 1), range(1, 2), 2),
}


def quantize(value, step=0.05):
    return round(round(value / step) * step, 6)


def frontality(landmarks):
    layout = LANDMARK_LAYOUTS.get(len(landmarks or []))

    if layout is None:
        return 0.5

    points = np.array(
        [[point["x"], point["y"]] for point in landmarks],
        dtype=np.float64,
    )
    left_indices, right_indices, nose_index = layout
    left = points[list(left_indices)].mean(axis=0)
    right = points[list(right_indices)].mean(axis=0)
    axis = right - left
    length = float(np.dot(axis, axis))

    if length == 0:
        return 0.0

    offset = np.dot(points[nose_index] - (left + right) / 2, axis) / length
    return float(np.clip(1.0 - abs(offset), 0.0, 1.0))


def sharpness(image, box):
    height, width = image.shape[:2]
    left = max(0, int(box["x"]))
    top = max(0, int(box["y"]))
    right = min(width, int(box["x"] + box["width"]))
    bottom = min(height, int(box["y"] + box["height"]))

    if right <= left or bottom <= top:
        return 0.0

    region = np.ascontiguousarray(image[top:bottom, left:right])

    if region.ndim == 3:
        region = cv2.cvtColor(region, cv2.COLOR_RGB2GRAY)

    variance = cv2.Laplacian(region, cv2.CV_64F).var()
    return float(min(1.0, variance / SHARPNESS_SATURATION))


def face_score(faces, image, focus_embedding):
    if focus_embedding:
        face = most_similar(faces, focus_embedding)
    else:
        face = largest(faces)

    if face is None:
        return 0.0

    height, width = image.shape[:2]
    size = min(1.0, area(face) / (width * height) / FULL_AREA_RATIO)
    return quantize(
        size
        * frontality(face.get("landmarks"))
        * sharpness(image, face["bounding_box"])
    )


def score_frames(images, detections, start_time, duration, focus_embedding):
    scores = []

    for index, (image, detection) in enumerate(
        zip(images, detections, strict=True)
    ):
        if index / ANALYSIS_FRAME_RATE >= duration - 1e-6:
            break

        if detection is None:
            continue

        faces = detection.get("faces") or []
        scores.append(
            {
                "time": start_time + index / ANALYSIS_FRAME_RATE,
                "score": face_score(faces, np.asarray(image), focus_embedding),
            }
        )

    return scores


def score_chunk(values, images):
    detections = values["detections"] or []

    if not images:
        return []

    if isinstance(detections, dict):
        detections = [detections]

    return score_frames(
        images,
        detections,
        values["start_time"] - values["delay"],
        values["end_time"] - values["start_time"],
        values["focus_embedding"],
    )


def read_frame(path):
    with Image.open(path) as image:
        return np.asarray(image.convert("RGB"))


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    frames = values["frames"] or []
    images = [read_frame(frame) for frame in frames]
    scores = score_chunk(values, images)

    for directory in {Path(frame).parent for frame in frames}:
        shutil.rmtree(directory)

    sys.stdout.write(json.dumps(scores))


if __name__ == "__main__":
    main()
