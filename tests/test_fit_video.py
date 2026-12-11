import json
import subprocess

import fit_video
import pytest


def make_source(path, size):
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"testsrc=size={size}:rate=30",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=48000",
            "-t",
            "1",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(path),
        ],
        check=True,
    )


def stream_types(path):
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    streams = json.loads(result.stdout)["streams"]
    return sorted(stream["codec_type"] for stream in streams)


@pytest.mark.parametrize(
    ("width", "height", "expected"),
    [
        (7680, 4320, (1920, 1080)),
        (2160, 3840, (1080, 1920)),
        (1921, 1081, (1920, 1080)),
        (1920, 1080, None),
        (1280, 720, None),
    ],
)
def test_fitted_size_caps_the_long_side(width, height, expected):
    assert fit_video.fitted_size(width, height) == expected


def test_fit_video_downscales_and_keeps_audio(tmp_path):
    source = tmp_path / "camera.mp4"
    make_source(source, "320x180")
    result = fit_video.fit_video(str(source), limit=160)
    assert result != str(source)
    assert fit_video.video_size(result) == (160, 90)
    assert stream_types(result) == ["audio", "video"]


def test_fit_video_keeps_a_rotated_video_upright(tmp_path):
    source = tmp_path / "camera.mp4"
    rotated = tmp_path / "rotated.mp4"
    make_source(source, "320x180")
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-display_rotation",
            "90",
            "-i",
            str(source),
            "-c",
            "copy",
            str(rotated),
        ],
        check=True,
    )
    assert fit_video.video_size(str(rotated)) == (180, 320)
    result = fit_video.fit_video(str(rotated), limit=160)
    assert fit_video.video_size(result) == (90, 160)


def test_fit_video_reuses_a_fitted_copy(tmp_path):
    source = tmp_path / "camera.mp4"
    make_source(source, "320x180")
    first = fit_video.fit_video(str(source), limit=160)
    modified = (tmp_path / first).stat().st_mtime_ns
    second = fit_video.fit_video(str(source), limit=160)
    assert second == first
    assert (tmp_path / second).stat().st_mtime_ns == modified


def test_fit_video_keeps_a_small_video(tmp_path):
    source = tmp_path / "camera.mp4"
    make_source(source, "320x180")
    assert fit_video.fit_video(str(source), limit=320) == str(source)
