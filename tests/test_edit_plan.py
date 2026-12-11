import build_edit_plan
import numpy as np
import pytest
from sampling import ANALYSIS_FRAME_RATE

BEAT_DURATION = 0.5
BEAT_COUNT = 64
CAMERA_COUNT = 3
END_TIME = BEAT_COUNT * BEAT_DURATION


def plan_input(
    beats, tracks, motion, faces, sensitivity=0.3, min_bars=2, max_bars=4
):
    return {
        "beats": beats,
        "beat_duration": BEAT_DURATION,
        "start_time": 0.0,
        "end_time": END_TIME,
        "min_bars": min_bars,
        "max_bars": max_bars,
        "frame_rate": 30.0,
        "tracks": tracks,
        "videos": [f"camera-{index}.mp4" for index in range(len(tracks))],
        "motion": motion,
        "faces": faces,
        "sensitivity": sensitivity,
        "focus_embedding": None,
        "target_width": 1280,
        "target_height": 720,
    }


def sample_times():
    return [
        step / ANALYSIS_FRAME_RATE
        for step in range(int(END_TIME * ANALYSIS_FRAME_RATE))
    ]


def zooming(time, event_times):
    return any(0 <= time - event < 1.0 for event in event_times)


def motion_samples(event_times):
    return [
        {
            "time": time,
            "zoom": 0.5 if zooming(time, event_times) else 0.0,
            "pan": 0.0,
        }
        for time in sample_times()
    ]


def face_samples():
    return [{"time": time, "score": 0.5} for time in sample_times()]


def rising_face_samples(event_times):
    return [
        {"time": time, "score": 0.8 if zooming(time, event_times) else 0.1}
        for time in sample_times()
    ]


def run_plan(events, piece_end=None, gap=None, face_events=None):
    piece_end = piece_end or {}
    face_events = face_events or {}
    low, high = gap or (0.0, -1.0)
    beats = [
        {"time": index * BEAT_DURATION, "strength": 1.0}
        for index in range(BEAT_COUNT)
        if not low <= index * BEAT_DURATION <= high
    ]
    tracks = [
        [
            {
                "start_time": 0.0,
                "end_time": piece_end.get(camera, END_TIME),
                "delay": 0.0,
            }
        ]
        for camera in range(CAMERA_COUNT)
    ]
    motion = [
        motion_samples(events.get(camera, []))
        for camera in range(CAMERA_COUNT)
    ]
    faces = [
        rising_face_samples(face_events[camera])
        if camera in face_events
        else face_samples()
        for camera in range(CAMERA_COUNT)
    ]
    values = plan_input(beats, tracks, motion, faces)
    return build_edit_plan.build_plan(values)


def test_cuts_on_next_camera_event():
    plan = run_plan(events={1: [6.0]})
    first_cut = plan["segments"][1]
    assert first_cut["source_index"] == 1
    assert first_cut["start_time"] == pytest.approx(6.0)
    assert first_cut["is_event"] is True


def test_cuts_on_next_camera_face_onset():
    plan = run_plan(events={}, face_events={1: [6.0]})
    first_cut = plan["segments"][1]
    assert first_cut["source_index"] == 1
    assert first_cut["start_time"] == pytest.approx(6.0)
    assert first_cut["is_event"] is True
    plain = run_plan(events={})["segments"][1]
    assert plain["start_time"] == pytest.approx(4.0)
    assert plain["is_event"] is False


def test_falls_back_to_accent_without_events():
    plan = run_plan(events={})
    assert all(not s["is_event"] for s in plan["segments"])
    assert [s["source_index"] for s in plan["segments"][:3]] == [0, 1, 2]


def test_window_stops_at_piece_end():
    plan = run_plan(events={2: [12.0]}, piece_end={1: 10.0})
    segment = next(s for s in plan["segments"] if s["source_index"] == 1)
    assert segment["end_time"] <= 10.0 + 1e-6


def test_plan_is_deterministic():
    assert run_plan(events={1: [6.0]}) == run_plan(events={1: [6.0]})


def test_event_onsets_reports_rising_crossings():
    values = [
        {"time": float(index), "zoom": value}
        for index, value in enumerate([0.0, 0.6, 0.7, 0.1, 0.5, 0.2])
    ]
    assert build_edit_plan.event_onsets(values, "zoom", 0.5) == [
        {"time": 1.0, "score": 0.6},
        {"time": 4.0, "score": 0.5},
    ]


def motion_series(zooms, pans=None):
    pans = pans or [0.0] * len(zooms)
    return [
        {"time": index / ANALYSIS_FRAME_RATE, "zoom": zoom, "pan": pan}
        for index, (zoom, pan) in enumerate(zip(zooms, pans, strict=True))
    ]


def test_camera_events_ignores_zoom_out():
    motion = motion_series([0.0] * 8 + [-0.8] * 8 + [0.0] * 8 + [0.4] * 8)
    events = build_edit_plan.camera_events(motion, [], 0.3)
    assert [event["time"] for event in events] == [6.0]


def test_plan_keeps_cutting_after_piece_ends_before_window():
    plan = run_plan(events={}, piece_end={1: 7.99})
    segments = plan["segments"]
    longest = 4 * 4 * BEAT_DURATION + 1e-6
    camera_one = next(s for s in segments if s["source_index"] == 1)
    assert camera_one["end_time"] <= 7.99 + 1e-6
    assert segments[-1]["end_time"] == pytest.approx(END_TIME)
    assert all(s["end_time"] - s["start_time"] <= longest for s in segments)


def test_plan_repicks_camera_when_piece_has_no_beat_left():
    plan = run_plan(events={}, piece_end={1: 7.99}, gap=(5.9, 7.99))
    segments = plan["segments"]
    assert segments[1]["source_index"] != 1
    assert segments[1]["end_time"] == pytest.approx(8.0)
    assert all(
        s["end_time"] <= 7.99 + 1e-6
        for s in segments
        if s["source_index"] == 1
    )
    plan = run_plan(events={1: [6.0]}, piece_end={1: 9.99}, gap=(7.9, 9.99))
    repicked = plan["segments"][1]
    assert repicked["source_index"] != 1
    assert repicked["end_time"] == pytest.approx(10.0)
    assert repicked["is_event"] is False


def test_same_camera_cut_is_not_event():
    plan = run_plan(events={0: [6.0]}, piece_end={1: 5.0, 2: 5.0})
    assert [s["source_index"] for s in plan["segments"][:2]] == [0, 0]
    assert all(not s["is_event"] for s in plan["segments"])


def test_repicked_last_segment_is_not_event():
    plan = run_plan(events={0: [25.0]}, piece_end={0: 30.0})
    last = plan["segments"][-1]
    assert last["start_time"] == pytest.approx(25.0)
    assert last["source_index"] != 0
    assert last["is_event"] is False


def test_camera_events_ignore_noisy_flat_series():
    rng = np.random.default_rng(0)
    count = 120
    motion = motion_series(
        rng.uniform(-0.03, 0.03, count).tolist(),
        rng.uniform(-0.1, 0.1, count).tolist(),
    )
    faces = [
        {"time": index / ANALYSIS_FRAME_RATE, "score": score}
        for index, score in enumerate(rng.uniform(0.45, 0.55, count))
    ]
    assert build_edit_plan.camera_events(motion, faces, 0.7) == []


def test_camera_events_single_step_is_one_event():
    motion = motion_series([0.0] * 20 + [0.5] * 20)
    events = build_edit_plan.camera_events(motion, [], 0.3)
    assert [event["time"] for event in events] == [5.0]


def test_camera_events_keep_one_of_two_steps_a_second_apart():
    motion = motion_series(
        [0.0] * 20 + [0.5] * 20,
        [0.0] * 24 + [0.6] * 16,
    )
    events = build_edit_plan.camera_events(motion, [], 0.3)
    assert len(events) == 1


def timed_series(runs, key):
    return [
        {"time": start + index / ANALYSIS_FRAME_RATE, key: value}
        for start, values in runs
        for index, value in enumerate(values)
    ]


def test_smooth_does_not_reach_across_gaps():
    values = timed_series(
        [(0.0, [0.0, 0.0, 0.0]), (2.0, [0.8, 0.0, 0.0])], "zoom"
    )
    smoothed = build_edit_plan.smooth(values, "zoom")
    assert [sample["zoom"] for sample in smoothed] == [0, 0, 0, 0.8, 0, 0]
    assert [sample["time"] for sample in smoothed] == [
        sample["time"] for sample in values
    ]


def test_camera_events_find_onset_after_long_gap():
    motion = [
        {"time": sample["time"], "zoom": sample["zoom"], "pan": 0.0}
        for sample in timed_series(
            [(0.0, [0.0] * 8), (3.5, [0.5] * 8)], "zoom"
        )
    ]
    events = build_edit_plan.camera_events(motion, [], 0.3)
    assert [event["time"] for event in events] == [3.5]


def test_event_onsets_after_gap_judge_existing_samples():
    quiet = timed_series([(0.0, [0.0] * 4), (1.25, [0.6, 0.6])], "zoom")
    loud = timed_series([(0.0, [0.6] * 4), (1.25, [0.6, 0.6])], "zoom")
    assert build_edit_plan.event_onsets(quiet, "zoom", 0.5) == [
        {"time": 1.25, "score": 0.6}
    ]
    assert build_edit_plan.event_onsets(loud, "zoom", 0.5) == []


def test_event_score_takes_best_event_within_half_beat():
    events = [
        {"time": 9.8, "score": 1.0},
        {"time": 10.2, "score": 2.0},
        {"time": 10.4, "score": 5.0},
    ]
    assert build_edit_plan.event_score(events, 10.0, 0.5) == 2.0
    assert build_edit_plan.event_score(events, 20.0, 0.5) is None
