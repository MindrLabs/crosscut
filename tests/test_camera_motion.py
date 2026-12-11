import math
import subprocess
import sys
import threading

import cv2
import measure_camera_motion
import numpy as np
import pytest
from sampling import ANALYSIS_FRAME_RATE

NOISY_FFMPEG = (
    "import sys;"
    "sys.stderr.write('x' * 1000000);"
    "sys.stderr.flush();"
    "sys.stdout.buffer.write(bytes(640 * 640 * 2));"
    "sys.exit(1)"
)


def textured(seed=0):
    return np.random.default_rng(seed).integers(0, 255, (360, 640), np.uint8)


def measure_motion(previous, current):
    detector = cv2.ORB_create(measure_camera_motion.FEATURE_COUNT)
    return measure_camera_motion.feature_motion(
        measure_camera_motion.frame_features(detector, previous),
        measure_camera_motion.frame_features(detector, current),
        previous.shape,
    )


def test_read_frames_reports_noisy_errors(monkeypatch):
    popen = subprocess.Popen

    def noisy(command, **kwargs):
        return popen([sys.executable, "-c", NOISY_FFMPEG], **kwargs)

    monkeypatch.setattr(subprocess, "Popen", noisy)
    result = {}

    def read():
        frames = measure_camera_motion.read_frames("camera.mp4", 0.0, 1.0)

        try:
            result["frames"] = sum(1 for _ in frames)
        except subprocess.CalledProcessError as error:
            result["error"] = error

    thread = threading.Thread(target=read, daemon=True)
    thread.start()
    thread.join(20)
    assert not thread.is_alive()
    assert result["error"].returncode == 1
    assert len(result["error"].stderr) == 1000000


def test_motion_series_reuses_one_detector(monkeypatch):
    base = textured()
    frames = [np.roll(base, 8 * index, axis=1) for index in range(5)]
    expected = [
        measure_motion(previous, current)
        for previous, current in zip(frames, frames[1:], strict=False)
    ]
    monkeypatch.setattr(
        measure_camera_motion,
        "read_frames",
        lambda path, start_time, end_time: iter(frames),
    )
    created = []
    orb_create = cv2.ORB_create

    def counted(*args):
        created.append(args)
        return orb_create(*args)

    monkeypatch.setattr(cv2, "ORB_create", counted)
    piece = {"start_time": 0.0, "end_time": 10.0, "delay": 0.0}
    samples = measure_camera_motion.motion_series(
        "camera.mp4", [piece], 0.0, 10.0
    )
    assert len(created) == 1
    assert [(sample["zoom"], sample["pan"]) for sample in samples] == [
        (log_scale * ANALYSIS_FRAME_RATE, shift * ANALYSIS_FRAME_RATE)
        for log_scale, shift in expected
    ]


def test_feature_motion_detects_zoom_in():
    base = textured()
    zoomed = cv2.resize(base, None, fx=1.1, fy=1.1)[18:378, 32:672]
    log_scale, shift = measure_motion(base, zoomed)
    assert log_scale == pytest.approx(math.log(1.1), abs=0.01)
    assert abs(shift) < 0.01


def test_feature_motion_detects_pan():
    base = textured()
    panned = np.roll(base, 32, axis=1)
    log_scale, shift = measure_motion(base, panned)
    assert abs(log_scale) < 0.01
    assert abs(shift) == pytest.approx(0.05, abs=0.01)


def test_feature_motion_flat_frames_is_none():
    flat = np.full((360, 640), 40, np.uint8)
    assert measure_motion(flat, flat) is None


def test_feature_motion_is_deterministic():
    base = textured()
    zoomed = cv2.resize(base, None, fx=1.1, fy=1.1)[18:378, 32:672]
    assert measure_motion(base, zoomed) == measure_motion(base, zoomed)
