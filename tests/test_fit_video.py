import json
import subprocess
import sys

import fit_video
import pytest
import yaml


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
        (7680, 4320, (640, 360)),
        (2160, 3840, (360, 640)),
        (641, 361, (640, 360)),
        (640, 360, None),
        (480, 270, None),
    ],
)
def test_fitted_size_caps_the_long_side(width, height, expected):
    assert fit_video.fitted_size(width, height) == expected


@pytest.mark.parametrize(
    ("stream", "expected"),
    [
        ({"duration": "60.0"}, 900),
        ({"duration": "7200.0"}, 3600),
        ({"duration": "N/A"}, 900),
        ({}, 900),
    ],
)
def test_hardware_timeout_grows_with_source_duration(stream, expected):
    assert fit_video.hardware_timeout(stream) == expected


def test_video_stream_reports_duration(tmp_path):
    source = tmp_path / "camera.mp4"
    make_source(source, "320x180")
    stream = fit_video.video_stream(str(source))
    assert float(stream["duration"]) == pytest.approx(1.0, abs=0.1)


def prepare_camera(compose, tmp_path, path):
    workflow = next(
        workflow
        for workflow in compose["workflows"]
        if workflow["id"] == "prepare-camera"
    )
    echo = "import sys; sys.stdout.write(sys.stdin.read())"
    components = [
        {
            "id": component_id,
            "type": "shell",
            "action": {
                "command": [sys.executable, "-c", echo],
                "stdin": "${input as text}",
                "output": "${result.stdout as json}",
            },
        }
        for component_id in ["camera-resolver", "video-fitter"]
    ]
    compose_path = tmp_path / "model-compose.yml"
    compose_path.write_text(
        yaml.safe_dump({"workflows": [workflow], "components": components}),
        encoding="utf-8",
    )
    output = tmp_path / "output.json"
    subprocess.run(
        [
            sys.executable,
            "-c",
            "from mindor.cli.compose import compose_command; "
            "compose_command()",
            "-f",
            str(compose_path),
            "run",
            "prepare-camera",
            "-i",
            json.dumps({"url": "", "path": path}),
            "-o",
            str(output),
        ],
        check=True,
        capture_output=True,
    )
    return json.loads(output.read_text(encoding="utf-8"))


def test_prepare_camera_fits_a_resolved_path(compose, tmp_path):
    prepared = prepare_camera(compose, tmp_path, "camera.mp4")
    assert prepared == {"path": "camera.mp4", "fitted": "camera.mp4"}


def test_prepare_camera_skips_fit_for_an_empty_path(compose, tmp_path):
    prepared = prepare_camera(compose, tmp_path, "")
    assert prepared["path"] == ""
    assert prepared["fitted"] != ""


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
