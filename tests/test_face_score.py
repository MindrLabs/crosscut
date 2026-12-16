import json
import subprocess
import sys

import build_edit_plan
import numpy as np
import sample_face_frames
import score_frames
import yaml
from PIL import Image


def face(box, nose_x=0.5):
    x, y, w, h = box
    landmarks = [{"x": x + w * 0.5, "y": y + h * 0.5} for _ in range(106)]

    for index in range(33, 43):
        landmarks[index] = {"x": x + w * 0.3, "y": y + h * 0.4}

    for index in range(87, 97):
        landmarks[index] = {"x": x + w * 0.7, "y": y + h * 0.4}

    landmarks[86] = {"x": x + w * nose_x, "y": y + h * 0.6}
    return {
        "bounding_box": {"x": x, "y": y, "width": w, "height": h},
        "landmarks": landmarks,
    }


def noise():
    rng = np.random.default_rng(0)
    return rng.integers(0, 255, (720, 1280, 3), np.uint8)


def test_bigger_frontal_face_scores_higher():
    image = noise()
    small = score_frames.face_score([face((600, 300, 60, 60))], image)
    large = score_frames.face_score([face((500, 200, 300, 300))], image)
    turned = score_frames.face_score([face((500, 200, 300, 300), 0.9)], image)
    assert large > small
    assert large > turned


def test_no_faces_scores_zero():
    image = np.zeros((720, 1280, 3), np.uint8)
    assert score_frames.face_score([], image) == 0.0


def test_quantize_absorbs_jitter():
    quantize = score_frames.quantize
    assert quantize(0.4012) == quantize(0.3991) == 0.4


def test_frontality_accepts_five_point_landmarks():
    frontal = [
        {"x": 30, "y": 40},
        {"x": 70, "y": 40},
        {"x": 50, "y": 60},
        {"x": 35, "y": 80},
        {"x": 65, "y": 80},
    ]
    turned = [*frontal[:2], {"x": 66, "y": 60}, *frontal[3:]]
    assert score_frames.frontality(frontal) == 1.0
    assert score_frames.frontality(turned) < 0.7


def test_frontality_is_neutral_for_unknown_layouts():
    assert score_frames.frontality(None) == 0.5
    assert score_frames.frontality([]) == 0.5
    assert score_frames.frontality([{"x": 0, "y": 0}] * 68) == 0.5


def test_score_frames_keeps_face_boxes():
    image = noise()
    values = {
        "detections": [
            {"faces": [face((500, 200, 300, 300))]},
            {"faces": []},
        ]
        * 3,
        "frame_times": [12.0, 12.5, 13.0, 13.5, 14.0, 14.5],
        "delay": 2.0,
    }
    scores = score_frames.score_chunk(values, [image] * 6)
    assert [sample["time"] for sample in scores] == [
        10.0,
        10.5,
        11.0,
        11.5,
        12.0,
        12.5,
    ]
    height, width = image.shape[:2]
    assert set(scores[0]) == {"time", "score", "face", "faces", "aspect"}
    assert scores[0]["score"] > 0
    assert scores[0]["face"] == {
        "x": 500 / width,
        "y": 200 / height,
        "width": 300 / width,
        "height": 300 / height,
    }
    assert scores[0]["aspect"] == width / height
    assert scores[1]["score"] == 0.0
    assert scores[1]["face"] is None


def test_score_frames_keeps_all_face_boxes():
    image = noise()
    height, width = image.shape[:2]
    values = {
        "detections": [
            {
                "faces": [
                    face((500, 200, 300, 300)),
                    face((100, 100, 50, 60)),
                ]
            },
            {"faces": []},
        ],
        "frame_times": [12.0, 12.5],
        "delay": 2.0,
    }
    scores = score_frames.score_chunk(values, [image] * 2)
    assert scores[0]["faces"] == [
        {
            "x": 500 / width,
            "y": 200 / height,
            "width": 300 / width,
            "height": 300 / height,
        },
        {
            "x": 100 / width,
            "y": 100 / height,
            "width": 50 / width,
            "height": 60 / height,
        },
    ]
    assert scores[1]["faces"] == []


def chunk_values(detections):
    return {
        "detections": detections,
        "frame_times": [12.0],
        "delay": 2.0,
    }


def test_score_frames_returns_empty_list_for_empty_chunk():
    assert score_frames.score_chunk(chunk_values(None), []) == []
    assert score_frames.score_chunk(chunk_values(None), None) == []


def test_score_frames_accepts_single_frame_detection():
    image = noise()
    detection = {"faces": [face((500, 200, 300, 300))]}
    single = score_frames.score_chunk(chunk_values(detection), [image])
    listed = score_frames.score_chunk(chunk_values([detection]), [image])
    assert single == listed
    assert [sample["time"] for sample in single] == [10.0]
    assert single[0]["score"] > 0


BATCH_DETECTOR = """
import json, sys
image = sys.argv[1]
if not image.startswith("x["):
    sys.exit(1)
count = image.count("ImageStreamResource")
sys.stdout.write(json.dumps([{"faces": ["batch"]}] * count))
"""

FRAME_DETECTOR = """
import base64, io, json, sys
from PIL import Image
image = Image.open(io.BytesIO(base64.b64decode(sys.stdin.read())))
if image.size == (9, 9):
    sys.exit(1)
sys.stdout.write(json.dumps({"faces": [image.size[0]]}))
"""


def run_chunk(compose, tmp_path, frames, detector):
    workflow = next(
        workflow
        for workflow in compose["workflows"]
        if workflow["id"] == "score-chunk-faces"
    )
    echo = "import sys; sys.stdout.write(sys.stdin.read())"
    components = [
        {
            "id": "chunk-frame-sampler",
            "type": "shell",
            "action": {
                "command": [sys.executable, "-c", echo],
                "stdin": "${input.video}",
                "output": "${result.stdout as json}",
            },
        },
        {
            "id": "face-detector",
            "type": "shell",
            "action": detector,
        },
        {
            "id": "frame-scorer",
            "type": "shell",
            "action": {
                "command": [sys.executable, "-c", echo],
                "stdin": "${input as text}",
                "output": "${result.stdout as json}",
            },
        },
    ]
    path = tmp_path / "model-compose.yml"
    path.write_text(
        yaml.safe_dump({"workflows": [workflow], "components": components}),
        encoding="utf-8",
    )
    output = tmp_path / "output.json"
    times = [index * 0.5 for index in range(len(frames))]
    values = {
        "video": json.dumps(
            {
                "frames": [str(frame) for frame in frames],
                "frame_times": times,
            }
        ),
        "start_time": 0.0,
        "end_time": 1.0,
        "beat_times": times,
        "delay": 0.0,
    }
    subprocess.run(
        [
            sys.executable,
            "-c",
            "from mindor.cli.compose import compose_command; "
            "compose_command()",
            "-f",
            str(path),
            "run",
            "score-chunk-faces",
            "-i",
            json.dumps(values),
            "-o",
            str(output),
        ],
        check=True,
        capture_output=True,
    )
    return json.loads(output.read_text(encoding="utf-8"))["detections"]


def write_frames(tmp_path, sizes):
    frames = []

    for index, size in enumerate(sizes):
        frame = tmp_path / f"{index}.png"
        Image.new("RGB", (size, size)).save(frame)
        frames.append(frame)

    return frames


def test_chunk_detects_faces_in_one_call(compose, tmp_path):
    frames = write_frames(tmp_path, [8, 8, 8])
    detector = {
        "command": [sys.executable, "-c", BATCH_DETECTOR, "x${input.image}"],
        "output": "${result.stdout as json}",
    }
    detections = run_chunk(compose, tmp_path, frames, detector)
    assert detections == [{"faces": ["batch"]}] * 3


def test_chunk_drops_only_frames_that_fail_after_batch_fails(
    compose, tmp_path
):
    frames = write_frames(tmp_path, [8, 9, 10])
    detector = {
        "command": [sys.executable, "-c", FRAME_DETECTOR],
        "stdin": "${input.image as base64}",
        "output": "${result.stdout as json}",
    }
    detections = run_chunk(compose, tmp_path, frames, detector)
    assert detections == [{"faces": [8]}, None, {"faces": [10]}]


def test_chunk_without_frames_skips_face_detection(compose, tmp_path):
    detector = {"command": [sys.executable, "-c", "raise SystemExit(1)"]}
    assert run_chunk(compose, tmp_path, [], detector) is None


def test_sample_face_frames_removes_partial_frames(monkeypatch, tmp_path):
    def partial(target, width, height, path):
        path.write_bytes(b"P6")
        return None

    monkeypatch.setattr(sample_face_frames, "FRAME_DIRECTORY", str(tmp_path))
    monkeypatch.setattr(sample_face_frames, "sample_frame", partial)
    sampled = sample_face_frames.sample_face_frames(
        [{"video": "camera.mp4", "start_time": 0.0}], 64, 64
    )
    assert sampled == {"frames": [None]}
    assert list(tmp_path.iterdir()) == []


def test_group_faces_groups_chunk_scores_by_camera():
    values = {
        "targets": [{"camera": c} for c in [1, 0, 1, 0]],
        "scores": [
            [{"time": 20.0, "score": 0.5}],
            [{"time": 0.0, "score": 0.1, "face": None, "aspect": 1.5}],
            [{"time": 10.0, "score": 0.2}],
            None,
        ],
        "tracks": [[], []],
    }
    faces = build_edit_plan.group_faces(
        values["targets"], values["scores"], values["tracks"]
    )
    assert faces == [
        [{"time": 0.0, "score": 0.1, "face": None, "aspect": 1.5}],
        [{"time": 10.0, "score": 0.2}, {"time": 20.0, "score": 0.5}],
    ]
