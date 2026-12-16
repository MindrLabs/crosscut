import json
import subprocess
import sys
from pathlib import Path

import concatenate_segments
import encode_segment as encode_segment_script
import pytest
from plan_zoom import plan_zoom

ROOT = Path(__file__).resolve().parent.parent


def shell_command(compose, component_id):
    component = next(
        component
        for component in compose["components"]
        if component["id"] == component_id
    )
    return [
        sys.executable if part == "${env.PYTHON | python}" else str(part)
        for part in component["action"]["command"]
    ]


def decoded_frames(path):
    return int(
        subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-count_frames",
                "-show_entries",
                "stream=nb_read_frames",
                "-of",
                "csv=p=0",
                str(path),
            ],
            capture_output=True,
            text=True,
            check=True,
        ).stdout
    )


def make_source(path):
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "testsrc=size=320x180:rate=30000/1001",
            "-t",
            "4",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(path),
        ],
        check=True,
    )


def encode_segment(compose, source, target, frame_count, dissolve=0):
    plan = plan_zoom(
        {
            "detections": [None] * 6,
            "transition_frames": 0,
            "is_first": False,
            "is_event": True,
            "frame_count": frame_count,
            "frame_rate": 30000 / 1001,
            "target_width": 160,
            "target_height": 90,
            "glow_intensity": 0.6,
            "dissolve_duration": dissolve,
            "previous_source_video": str(source),
            "previous_end_time": 1.0,
            "next_source_video": str(source),
            "next_start_time": 3.0,
        }
    )
    values = {
        "start_time": 0.51,
        "video": str(source),
        "frame_count": frame_count,
        "filter": plan["filter"],
        "overlays": plan["overlays"],
        "path": str(target),
        "target_width": 160,
        "target_height": 90,
    }
    subprocess.run(
        shell_command(compose, "segment-encoder"),
        input=json.dumps(values).encode("utf-8"),
        cwd=ROOT,
        check=True,
    )


@pytest.mark.parametrize("dissolve", [0, 0.2])
@pytest.mark.parametrize("frame_count", [30, 31, 61])
def test_segment_encodes_exact_frame_count(
    compose, tmp_path, frame_count, dissolve
):
    source = tmp_path / "source.mp4"
    target = tmp_path / "segment.mp4"
    make_source(source)
    encode_segment(compose, source, target, frame_count, dissolve)
    assert decoded_frames(target) == frame_count


def test_encode_command_layers_overlays():
    overlay = {
        "video": "next.mp4",
        "start_time": 2.9,
        "frame_count": 3,
        "filter": "fps=30,format=yuva420p",
    }
    values = {
        "start_time": 1.0,
        "video": "current.mp4",
        "frame_count": 30,
        "overlays": [overlay],
        "path": "segment.mp4",
    }
    command = encode_segment_script.encode_command(values, [], "fps=30")
    assert command.count("-i") == 2
    graph = command[command.index("-filter_complex") + 1]
    assert "overlay=" in graph
    assert "eof_action=pass" in graph
    assert "-vf" not in command


def test_segment_list_quotes_absolute_paths(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    paths = [".cache/segments/a.mp4", "it's.mp4"]
    result = concatenate_segments.list_segments(paths)
    lines = Path(result["list"]).read_text(encoding="utf-8").splitlines()
    root = tmp_path.resolve().as_posix()
    assert lines == [
        f"file '{root}/.cache/segments/a.mp4'",
        f"file '{root}/it'\\''s.mp4'",
    ]
    assert result["path"].endswith(".mp4")
    assert Path(result["path"]).parent == Path(result["list"]).parent


def test_concatenated_segments_keep_every_frame(
    compose, tmp_path, monkeypatch
):
    monkeypatch.chdir(tmp_path)
    source = tmp_path / "source.mp4"
    make_source(source)
    frame_counts = [31, 30, 61, 17]
    segments = []

    for index, frame_count in enumerate(frame_counts):
        segment = tmp_path / f"segment-{index}.mp4"
        encode_segment(compose, source, segment, frame_count)
        segments.append(str(segment))

    result = concatenate_segments.list_segments(segments)
    concatenate_segments.concatenate(result)
    assert decoded_frames(result["path"]) == sum(frame_counts)
