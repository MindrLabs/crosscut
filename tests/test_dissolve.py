import pytest
from locate_face_frames import locate_face_frames
from plan_zoom import plan_zoom


def face(x, y, size):
    return {
        "bounding_box": {"x": x, "y": y, "width": size, "height": size},
        "embedding": [1.0, 0.0],
    }


def plan_zoom_input(dissolve, is_first=False, frame_count=120, **segment):
    return {
        "detections": [None] * 6,
        "transition_frames": 18,
        "is_first": is_first,
        "frame_rate": 30.0,
        "target_width": 1280,
        "target_height": 720,
        "glow_intensity": 0,
        "is_event": False,
        "frame_count": frame_count,
        "dissolve_duration": dissolve,
        "previous_source_video": None if is_first else "previous.mp4",
        "previous_end_time": None if is_first else 10.0,
        "next_source_video": "next.mp4",
        "next_start_time": 20.0,
        **segment,
    }


def test_dissolve_overlays_center_on_cut():
    head, tail = plan_zoom(plan_zoom_input(0.2))["overlays"]
    assert head["video"] == "previous.mp4"
    assert head["start_time"] == pytest.approx(10.0)
    assert head["frame_count"] == 3
    assert head["offset"] == 0
    assert head["alpha_from"] == pytest.approx(5 / 12)
    assert head["alpha_to"] == pytest.approx(1 / 12)
    assert tail["video"] == "next.mp4"
    assert tail["start_time"] == pytest.approx(20.0 - 3 / 30)
    assert tail["frame_count"] == 3
    assert tail["offset"] == 117
    assert tail["alpha_from"] == pytest.approx(1 / 12)
    assert tail["alpha_to"] == pytest.approx(5 / 12)
    assert "trim=end_frame=3" in tail["filter"]
    assert "setpts=PTS-STARTPTS+117/(30*TB)" in tail["filter"]
    assert "format=yuva420p" in tail["filter"]


def test_dissolve_tail_starts_where_next_zoom_starts():
    values = {
        **plan_zoom_input(0.2),
        "detections": [
            None,
            None,
            None,
            {"faces": [face(500, 200, 200)]},
            {"faces": [face(600, 300, 100)]},
            None,
        ],
    }
    head, tail = plan_zoom(values)["overlays"]
    assert "zoompan=" not in head["filter"]
    assert "zoompan=z='1280/(640.0+(640.0)*0)'" in tail["filter"]
    assert tail["filter"].index("zoompan=") < tail["filter"].index("trim=")


def test_locate_face_frames_adds_next_cut_frames():
    segment = {
        "start_time": 4.0,
        "end_time": 6.0,
        "frame_count": 60,
        "source_video": "current.mp4",
        "previous_source_video": "previous.mp4",
        "previous_end_time": 4.0,
        "next_source_video": "next.mp4",
        "next_start_time": 7.0,
    }
    targets = locate_face_frames(segment, 30, 0.6)["targets"]
    assert targets[3]["video"] == "current.mp4"
    assert targets[3]["start_time"] == pytest.approx(6.0 - 1 / 30)
    assert targets[4]["video"] == "next.mp4"
    assert targets[4]["start_time"] == pytest.approx(7.0)
    assert targets[5]["video"] == "current.mp4"
    assert targets[5]["start_time"] == pytest.approx(6.0 - 19 / 30)
    still = locate_face_frames(segment, 30, 0)["targets"]
    assert [target["video"] for target in still[3:]] == [None, None, None]


def test_dissolve_gives_odd_frame_after_cut():
    head, tail = plan_zoom(plan_zoom_input(0.1))["overlays"]
    assert head["frame_count"] == 2
    assert tail["frame_count"] == 1


def test_dissolve_skips_first_and_last_cut():
    first = plan_zoom(plan_zoom_input(0.2, is_first=True))["overlays"]
    last = plan_zoom(
        plan_zoom_input(0.2, next_source_video=None, next_start_time=None)
    )["overlays"]
    assert [overlay["video"] for overlay in first] == ["next.mp4"]
    assert [overlay["video"] for overlay in last] == ["previous.mp4"]


def test_dissolve_off_has_no_overlays():
    assert plan_zoom(plan_zoom_input(0))["overlays"] == []


def test_dissolve_skips_half_without_footage():
    overlays = plan_zoom(plan_zoom_input(0.2, next_start_time=0.05))[
        "overlays"
    ]
    assert [overlay["video"] for overlay in overlays] == ["previous.mp4"]


def test_dissolve_skips_halves_outside_synced_piece():
    overlays = plan_zoom(
        plan_zoom_input(
            0.2, previous_piece_end_time=10.05, next_piece_start_time=19.95
        )
    )["overlays"]
    assert overlays == []
    kept = plan_zoom(
        plan_zoom_input(
            0.2, previous_piece_end_time=10.1, next_piece_start_time=19.9
        )
    )["overlays"]
    assert [overlay["video"] for overlay in kept] == [
        "previous.mp4",
        "next.mp4",
    ]


def test_locate_face_frames_reads_plan_without_next_camera():
    segment = {
        "start_time": 4.0,
        "end_time": 6.0,
        "frame_count": 60,
        "source_video": "current.mp4",
        "previous_source_video": "previous.mp4",
        "previous_end_time": 4.0,
    }
    targets = locate_face_frames(segment, 30, 0.6)["targets"]
    assert [target["video"] for target in targets[3:]] == [None, None, None]


def test_dissolve_fits_short_segment():
    overlays = plan_zoom(plan_zoom_input(0.33, frame_count=4))["overlays"]
    assert [overlay["frame_count"] for overlay in overlays] == [2, 2]
    assert overlays[1]["offset"] == 2
