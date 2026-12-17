import itertools
import time as time_module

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
        "source_videos": [
            f"camera-{index}.mp4" for index in range(len(tracks))
        ],
        "motion": motion,
        "faces": faces,
        "sensitivity": sensitivity,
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
            "pan_x": 0.0,
            "pan_y": 0.0,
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


def run_plan(
    events, piece_end=None, gap=None, face_events=None, shot_cuts=None
):
    piece_end = piece_end or {}
    face_events = face_events or {}
    shot_cuts = shot_cuts or {}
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
    values["shot_cuts"] = [
        shot_cuts.get(camera, []) for camera in range(CAMERA_COUNT)
    ]
    return build_edit_plan.build_plan(values)


def test_touches_shot_cut_spans_reach_before_event():
    event = {"time": 5.0, "peak_time": 6.0, "score": 1.0}
    assert build_edit_plan.touches_shot_cut(event, [5.8], 0.5)
    assert build_edit_plan.touches_shot_cut(event, [4.6], 0.5)
    assert not build_edit_plan.touches_shot_cut(event, [7.0], 0.5)
    assert not build_edit_plan.touches_shot_cut(event, [4.0], 0.5)


def test_plan_ignores_face_event_peaking_at_shot_cut():
    plan = run_plan(events={}, face_events={0: [5.0]}, shot_cuts={0: [5.0]})
    assert plan["segments"][1]["is_event"] is False


def test_shot_cut_between_includes_both_ends():
    between = build_edit_plan.shot_cut_between
    assert between([5.5], 5.5, 6.1)
    assert between([6.1], 5.5, 6.1)
    assert not between([6.2], 5.5, 6.1)
    assert not between([5.4], 5.5, 6.1)


def test_plan_avoids_incoming_shot_cut_detected_just_before_cut():
    plan = run_plan(events={0: [5.0]}, shot_cuts={1: [4.95]})
    first_cut = plan["segments"][1]
    assert (first_cut["source_index"], first_cut["start_time"]) != (1, 5.0)


def test_highlight_outranks_continuity():
    start = (0, 0, 0, 0, 0)
    event_cut = build_edit_plan.add_cost(start, 0, 0, 1, -9999, 0)
    smooth_cut = build_edit_plan.add_cost(start, 0, 0, 0, 9999, 0)
    assert event_cut < smooth_cut


def test_plan_avoids_cut_right_before_incoming_shot_cut():
    plain = run_plan(events={0: [5.0]})["segments"][1]
    assert (plain["source_index"], plain["start_time"]) == (1, 5.0)
    plan = run_plan(events={0: [5.0]}, shot_cuts={1: [5.1]})
    first_cut = plan["segments"][1]
    assert (first_cut["source_index"], first_cut["start_time"]) != (1, 5.0)


def test_plan_avoids_cut_right_after_outgoing_shot_cut():
    plain = run_plan(events={})["segments"]
    assert (plain[0]["source_index"], plain[1]["start_time"]) == (0, 8.0)
    segments = run_plan(events={}, shot_cuts={0: [7.8]})["segments"]
    assert (segments[0]["source_index"], segments[1]["start_time"]) != (0, 8.0)


def test_cuts_on_current_camera_event_peak():
    plan = run_plan(events={0: [5.0]})
    first_cut = plan["segments"][1]
    assert first_cut["source_index"] == 1
    assert first_cut["start_time"] == pytest.approx(5.0)
    assert first_cut["is_event"] is True


def test_cuts_on_current_camera_face_event_peak():
    plan = run_plan(events={}, face_events={0: [5.0]})
    first_cut = plan["segments"][1]
    assert first_cut["source_index"] == 1
    assert first_cut["start_time"] == pytest.approx(5.0)
    assert first_cut["is_event"] is True
    plain = run_plan(events={})["segments"][1]
    assert plain["start_time"] == pytest.approx(8.0)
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
        {
            "time": index / ANALYSIS_FRAME_RATE,
            "zoom": zoom,
            "pan": pan,
            "pan_x": pan,
            "pan_y": 0.0,
        }
        for index, (zoom, pan) in enumerate(zip(zooms, pans, strict=True))
    ]


def test_series_events_ignores_zoom_out():
    motion = motion_series([0.0] * 8 + [-0.8] * 8 + [0.0] * 8 + [0.4] * 8)
    events = build_edit_plan.series_events(
        build_edit_plan.event_series(motion, [], 0.3, BEAT_DURATION)
    )
    assert [event["time"] for event in events] == [6.0]


def test_plan_keeps_cutting_after_piece_ends_before_window():
    plan = run_plan(events={}, piece_end={1: 7.99})
    segments = plan["segments"]
    longest = 4 * 4 * BEAT_DURATION + 1e-6
    assert all(
        s["end_time"] <= 7.99 + 1e-6
        for s in segments
        if s["source_index"] == 1
    )
    assert segments[-1]["end_time"] == pytest.approx(END_TIME)
    assert all(s["end_time"] - s["start_time"] <= longest for s in segments)


def test_plan_repicks_camera_when_piece_has_no_beat_left():
    plan = run_plan(events={}, piece_end={1: 7.99}, gap=(5.9, 7.99))
    segments = plan["segments"]
    assert segments[1]["source_index"] != 1
    assert segments[1]["end_time"] == pytest.approx(8.0)
    assert segments[-1]["end_time"] == pytest.approx(END_TIME)
    assert all(
        s["end_time"] <= 7.99 + 1e-6
        for s in segments
        if s["source_index"] == 1
    )


def test_same_camera_cut_is_not_event():
    plan = run_plan(events={0: [6.0]}, piece_end={1: 5.0, 2: 5.0})
    assert [s["start_time"] for s in plan["segments"]] == [
        0.0,
        8.0,
        16.0,
        24.0,
    ]
    assert {s["source_index"] for s in plan["segments"]} == {0}
    assert all(not s["is_event"] for s in plan["segments"])


def test_series_events_ignore_noisy_flat_series():
    rng = np.random.default_rng(0)
    count = 120
    motion = motion_series(
        rng.uniform(-0.03, 0.03, count).tolist(),
        rng.uniform(-0.1, 0.1, count).tolist(),
    )
    faces = [
        {"time": index * BEAT_DURATION, "score": score}
        for index, score in enumerate(rng.uniform(0.45, 0.55, count))
    ]
    assert (
        build_edit_plan.series_events(
            build_edit_plan.event_series(motion, faces, 0.7, BEAT_DURATION)
        )
        == []
    )


def test_series_events_single_step_is_one_event():
    motion = motion_series([0.0] * 20 + [0.5] * 20)
    events = build_edit_plan.series_events(
        build_edit_plan.event_series(motion, [], 0.3, BEAT_DURATION)
    )
    assert [event["time"] for event in events] == [5.0]


def test_series_events_keep_one_of_two_steps_a_second_apart():
    motion = motion_series(
        [0.0] * 20 + [0.5] * 20,
        [0.0] * 24 + [0.6] * 16,
    )
    events = build_edit_plan.series_events(
        build_edit_plan.event_series(motion, [], 0.3, BEAT_DURATION)
    )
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
    smoothed = build_edit_plan.smooth(
        values, "zoom", build_edit_plan.MOTION_STEP
    )
    assert [sample["zoom"] for sample in smoothed] == [0, 0, 0, 0.8, 0, 0]
    assert [sample["time"] for sample in smoothed] == [
        sample["time"] for sample in values
    ]


def test_series_events_find_onset_after_long_gap():
    motion = [
        {"time": sample["time"], "zoom": sample["zoom"], "pan": 0.0}
        for sample in timed_series(
            [(0.0, [0.0] * 8), (3.5, [0.5] * 8)], "zoom"
        )
    ]
    events = build_edit_plan.series_events(
        build_edit_plan.event_series(motion, [], 0.3, BEAT_DURATION)
    )
    assert [event["time"] for event in events] == [3.5]


def test_event_onsets_after_gap_judge_existing_samples():
    quiet = timed_series([(0.0, [0.0] * 4), (1.25, [0.6, 0.6])], "zoom")
    loud = timed_series([(0.0, [0.6] * 4), (1.25, [0.6, 0.6])], "zoom")
    assert build_edit_plan.event_onsets(quiet, "zoom", 0.5) == [
        {"time": 1.25, "score": 0.6}
    ]
    assert build_edit_plan.event_onsets(loud, "zoom", 0.5) == []


def test_event_score_takes_best_event_peaking_in_the_last_beat():
    events = [
        {"time": 8.0, "peak_time": 9.6, "score": 1.0},
        {"time": 8.5, "peak_time": 9.9, "score": 2.0},
        {"time": 3.0, "peak_time": 9.8, "score": 4.0},
        {"time": 9.0, "peak_time": 10.2, "score": 5.0},
    ]
    assert build_edit_plan.event_score(events, 6.0, 10.0, 0.5) == 2.0
    assert build_edit_plan.event_score(events, 6.0, 20.0, 0.5) is None


def test_ranker_averages_ties():
    rank = build_edit_plan.ranker([1, 2, 2, 3])
    assert rank(2) == 0.5
    assert rank(1) == 0.125
    assert rank(5) == 1.0
    assert build_edit_plan.ranker([])(7) == 0.5


def test_visible_face_maps_into_center_crop():
    face = {"x": 0.45, "y": 0.4, "width": 0.1, "height": 0.2}
    visible = build_edit_plan.visible_face(face, 16 / 9, 9 / 16)
    share = (9 / 16) / (16 / 9)
    assert visible["x"] == pytest.approx((0.45 - (1 - share) / 2) / share)
    assert visible["width"] == pytest.approx(0.1 / share)
    assert visible["y"] == 0.4
    assert visible["height"] == 0.2


def test_visible_face_drops_face_outside_crop():
    face = {"x": 0.0, "y": 0.4, "width": 0.05, "height": 0.1}
    assert build_edit_plan.visible_face(face, 16 / 9, 9 / 16) is None
    assert build_edit_plan.visible_face(None, 16 / 9, 16 / 9) is None


def test_same_shot_nearest_takes_closest_sample_within_reach():
    samples = [{"time": 1.0}, {"time": 2.0}, {"time": 3.0}]
    nearest = build_edit_plan.same_shot_nearest
    assert nearest(samples, 2.5, 0.5, []) == {"time": 2.0}
    assert nearest(samples, 2.9, 0.5, []) == {"time": 3.0}
    assert nearest(samples, 5.0, 0.5, []) is None


def test_continuity_prefers_same_size_and_place():
    box = {"x": 0.4, "y": 0.4, "width": 0.2, "height": 0.2}
    larger = {"x": 0.3, "y": 0.3, "width": 0.4, "height": 0.4}
    assert build_edit_plan.continuity(box, box) == (0.0, 0.0)
    size, distance = build_edit_plan.continuity(box, larger)
    assert size > 0
    assert distance == 0.0
    assert build_edit_plan.continuity(box, None) is None


def test_opposite_pans_conflict():
    assert build_edit_plan.opposite_pans((0.5, 0.0), (-0.5, 0.1), 0.2, 0.2)
    assert not build_edit_plan.opposite_pans((0.5, 0.0), (0.5, 0.1), 0.2, 0.2)
    assert not build_edit_plan.opposite_pans((0.5, 0.0), (-0.1, 0.0), 0.2, 0.2)
    assert not build_edit_plan.opposite_pans(None, (-0.5, 0.0), 0.2, 0.2)


def test_pan_vector_averages_samples_in_range():
    motion = [
        {"time": 1.0, "pan_x": 0.2, "pan_y": 0.0},
        {"time": 1.25, "pan_x": 0.4, "pan_y": 0.2},
        {"time": 3.0, "pan_x": 9.0, "pan_y": 9.0},
    ]
    assert build_edit_plan.pan_vector(motion, 1.0, 1.5) == pytest.approx(
        (0.3, 0.1)
    )
    assert build_edit_plan.pan_vector(motion, 5.0, 6.0) is None


def test_pan_vector_skips_samples_without_direction():
    motion = [{"time": 1.0, "zoom": 0.0, "pan": 0.3}]
    assert build_edit_plan.pan_vector(motion, 0.5, 1.5) is None


WIDE_FACE = {"x": 0.45, "y": 0.4, "width": 0.1, "height": 0.2}


def test_plan_reads_older_analysis_without_direction_or_aspect():
    beats = [
        {"time": index * BEAT_DURATION, "strength": 1.0}
        for index in range(BEAT_COUNT)
    ]
    tracks = [
        [{"start_time": 0.0, "end_time": END_TIME, "delay": 0.0}]
        for _ in range(CAMERA_COUNT)
    ]
    motion = [
        [{"time": time, "zoom": 0.0, "pan": 0.0} for time in sample_times()]
        for _ in range(CAMERA_COUNT)
    ]
    faces = [
        [
            {"time": time, "score": 0.5, "face": WIDE_FACE}
            for time in sample_times()
        ]
        for _ in range(CAMERA_COUNT)
    ]
    plan = build_edit_plan.build_plan(plan_input(beats, tracks, motion, faces))
    assert plan["segments"][-1]["end_time"] == pytest.approx(END_TIME)


def test_event_series_reports_thresholds():
    motion = motion_series([0.0] * 20 + [0.5] * 20)
    series = build_edit_plan.event_series(motion, [], 0.3, BEAT_DURATION)
    assert [key for _, key, _ in series] == ["zoom", "pan"]
    assert series[0][2] == pytest.approx(0.5)
    assert series[1][2] == build_edit_plan.EVENT_FLOORS["pan"]


CLOSE_FACE = {"x": 0.3, "y": 0.1, "width": 0.4, "height": 0.8}
NEAR_CLOSE_FACE = {"x": 0.32, "y": 0.15, "width": 0.36, "height": 0.7}
GROUP_FACES = [
    {"x": 0.1 + 0.18 * index, "y": 0.4, "width": 0.05, "height": 0.09}
    for index in range(5)
]


def area(box):
    return box["width"] * box["height"]


def boxed_face_samples(box):
    faces = box if isinstance(box, list) else [box] if box else []
    return [
        {
            "time": time,
            "score": 0.5,
            "face": max(faces, key=area, default=None),
            "faces": faces,
            "aspect": 16 / 9,
        }
        for time in sample_times()
    ]


def steady_zoom_samples():
    return [
        {"time": time, "zoom": 0.5, "pan": 0.0, "pan_x": 0.0, "pan_y": 0.0}
        for time in sample_times()
    ]


def box_plan(boxes, motion=None, end_time=END_TIME):
    cameras = len(boxes)
    beats = [
        {"time": index * BEAT_DURATION, "strength": 1.0}
        for index in range(BEAT_COUNT)
    ]
    tracks = [
        [{"start_time": 0.0, "end_time": END_TIME, "delay": 0.0}]
        for _ in range(cameras)
    ]
    motion = motion or [motion_samples([]) for _ in range(cameras)]
    faces = [boxed_face_samples(box) for box in boxes]
    values = plan_input(beats, tracks, motion, faces)
    values["end_time"] = end_time
    return build_edit_plan.build_plan(values)


def test_plan_prefers_matching_face_when_highlights_tie():
    plan = box_plan([CLOSE_FACE, WIDE_FACE, CLOSE_FACE], end_time=12.0)
    assert plan["segments"][1]["source_index"] == 2


def test_face_layout_summarizes_visible_faces():
    outside = {"x": 0.0, "y": 0.4, "width": 0.05, "height": 0.1}
    inside = {"x": 0.45, "y": 0.4, "width": 0.1, "height": 0.2}
    layout = build_edit_plan.face_layout([outside, inside], 16 / 9, 9 / 16)
    assert layout["count"] == 1
    assert layout["hull"] == pytest.approx(
        build_edit_plan.visible_face(inside, 16 / 9, 9 / 16)
    )
    assert build_edit_plan.face_layout([outside], 16 / 9, 9 / 16) is None
    assert build_edit_plan.face_layout([], 16 / 9, 16 / 9) is None


def test_layout_distance_prefers_same_shot_size():
    wide = build_edit_plan.face_layout(GROUP_FACES, 16 / 9, 16 / 9)
    other_wide = build_edit_plan.face_layout(
        [{**box, "y": 0.3} for box in GROUP_FACES[:4]], 16 / 9, 16 / 9
    )
    close = build_edit_plan.face_layout([CLOSE_FACE], 16 / 9, 16 / 9)
    assert sum(build_edit_plan.layout_distance(wide, other_wide)) < sum(
        build_edit_plan.layout_distance(wide, close)
    )


def test_same_shot_nearest_skips_samples_across_cut():
    samples = [{"time": 4.0}, {"time": 4.5}]
    assert build_edit_plan.same_shot_nearest(samples, 4.2, 0.25, []) == {
        "time": 4.0
    }
    assert build_edit_plan.same_shot_nearest(samples, 4.2, 0.35, [4.3]) == {
        "time": 4.0
    }
    assert build_edit_plan.same_shot_nearest(samples, 4.4, 0.45, [4.3]) == {
        "time": 4.5
    }
    assert build_edit_plan.same_shot_nearest(samples, 4.28, 0.3, [4.3]) == {
        "time": 4.0
    }


def test_plan_prefers_matching_layout():
    plan = box_plan(
        [GROUP_FACES, [GROUP_FACES[0]], GROUP_FACES[:4]], end_time=12.0
    )
    assert plan["segments"][1]["source_index"] == 2


def test_plan_links_faceless_cameras():
    plan = box_plan([None, CLOSE_FACE, None], end_time=12.0)
    assert plan["segments"][1]["source_index"] == 2


def test_plan_ignores_incoming_camera_zoom():
    motion = [motion_samples([]), steady_zoom_samples(), motion_samples([])]
    plan = box_plan([CLOSE_FACE, NEAR_CLOSE_FACE, None], motion, 12.0)
    sources = [s["source_index"] for s in plan["segments"]]
    assert (0, 1) in set(itertools.pairwise(sources))


def test_plan_avoids_aba_with_three_cameras():
    plan = box_plan([CLOSE_FACE, CLOSE_FACE, WIDE_FACE])
    sources = [s["source_index"] for s in plan["segments"]]
    assert len(sources) >= 3
    assert all(
        earlier != later
        for earlier, later in zip(sources, sources[2:], strict=False)
    )


def test_plan_avoids_aba_across_same_camera_cut():
    beats = [
        {"time": index * BEAT_DURATION, "strength": 1.0}
        for index in range(BEAT_COUNT)
    ]
    tracks = [
        [{"start_time": 22.0, "end_time": END_TIME, "delay": 0.0}],
        [{"start_time": 0.0, "end_time": END_TIME, "delay": 0.0}],
        [
            {"start_time": 0.0, "end_time": 6.0, "delay": 0.0},
            {"start_time": 22.0, "end_time": END_TIME, "delay": 0.0},
        ],
    ]
    motion = [motion_samples([]) for _ in range(CAMERA_COUNT)]
    faces = [face_samples() for _ in range(CAMERA_COUNT)]
    plan = build_edit_plan.build_plan(plan_input(beats, tracks, motion, faces))
    sources = [
        source
        for source, _ in itertools.groupby(
            s["source_index"] for s in plan["segments"]
        )
    ]
    assert len(sources) >= 3
    assert all(
        earlier != later
        for earlier, later in zip(sources, sources[2:], strict=False)
    )


def test_plan_segment_lengths_stay_in_range():
    plan = run_plan(events={0: [5.0], 1: [13.0], 2: [21.0]})
    shortest = 2 * 4 * BEAT_DURATION - 0.05
    longest = 4 * 4 * BEAT_DURATION + 0.05
    assert all(
        shortest <= s["end_time"] - s["start_time"] <= longest
        for s in plan["segments"]
    )
    assert plan["segments"][-1]["end_time"] == pytest.approx(END_TIME)


def test_plan_cuts_when_every_piece_ends_before_song():
    plan = run_plan(events={}, piece_end={0: 31.9, 1: 31.9, 2: 31.9})
    longest = 4 * 4 * BEAT_DURATION + 0.05
    assert len(plan["segments"]) > 1
    assert all(
        s["end_time"] - s["start_time"] <= longest for s in plan["segments"]
    )


def test_plan_resumes_cutting_after_gap_no_camera_covers():
    beats = [
        {"time": index * BEAT_DURATION, "strength": 1.0}
        for index in range(BEAT_COUNT)
    ]
    tracks = [
        [
            {"start_time": 0.0, "end_time": 14.0, "delay": 0.0},
            {"start_time": 18.0, "end_time": END_TIME, "delay": 0.0},
        ]
        for _ in range(CAMERA_COUNT)
    ]
    motion = [motion_samples([]) for _ in range(CAMERA_COUNT)]
    faces = [face_samples() for _ in range(CAMERA_COUNT)]
    plan = build_edit_plan.build_plan(plan_input(beats, tracks, motion, faces))
    segments = plan["segments"]
    longest = 4 * 4 * BEAT_DURATION + 1e-6
    assert any(s["start_time"] == pytest.approx(18.0) for s in segments)
    assert all(s["end_time"] - s["start_time"] <= longest for s in segments)
    assert segments[-1]["end_time"] == pytest.approx(END_TIME)


def test_segments_know_next_source():
    segments = run_plan(events={0: [5.0]})["segments"]
    assert len(segments) > 1
    for current, following in itertools.pairwise(segments):
        assert current["next_source_video"] == following["source_video"]
        assert current["next_start_time"] == following["start_time"]
    assert segments[-1]["next_source_video"] is None
    assert segments[-1]["next_start_time"] is None


def test_segments_know_neighbor_piece_bounds():
    segments = run_plan(events={0: [5.0]})["segments"]
    assert segments[0]["previous_piece_end_time"] is None
    assert segments[1]["previous_piece_end_time"] == pytest.approx(END_TIME)
    assert segments[0]["next_piece_start_time"] == pytest.approx(0.0)
    assert segments[-1]["next_piece_start_time"] is None


def test_plan_handles_long_song_quickly():
    beat_duration = 0.36
    end_time = 500 * beat_duration
    times = [step / ANALYSIS_FRAME_RATE for step in range(int(end_time * 4))]
    rng = np.random.default_rng(0)
    cameras = 6
    values = {
        "beats": [
            {"time": index * beat_duration, "strength": float(strength)}
            for index, strength in enumerate(rng.random(500))
        ],
        "beat_duration": beat_duration,
        "start_time": 0.0,
        "end_time": end_time,
        "min_bars": 2,
        "max_bars": 4,
        "frame_rate": 30.0,
        "tracks": [
            [{"start_time": 0.0, "end_time": end_time, "delay": 0.0}]
            for _ in range(cameras)
        ],
        "source_videos": [f"camera-{index}.mp4" for index in range(cameras)],
        "motion": [
            [
                {
                    "time": time,
                    "zoom": float(zoom),
                    "pan": abs(float(pan)),
                    "pan_x": float(pan),
                    "pan_y": 0.0,
                }
                for time, zoom, pan in zip(
                    times,
                    rng.normal(0, 0.1, len(times)),
                    rng.normal(0, 0.2, len(times)),
                    strict=True,
                )
            ]
            for _ in range(cameras)
        ],
        "faces": [
            [
                {
                    "time": index * beat_duration,
                    "score": float(score),
                    "face": {
                        "x": 0.4,
                        "y": 0.3,
                        "width": float(size),
                        "height": float(size),
                    },
                    "aspect": 16 / 9,
                }
                for index, (score, size) in enumerate(
                    zip(
                        rng.random(500),
                        rng.uniform(0.05, 0.4, 500),
                        strict=True,
                    )
                )
            ]
            for _ in range(cameras)
        ],
        "sensitivity": 0.3,
        "target_width": 1280,
        "target_height": 720,
    }
    started = time_module.perf_counter()
    plan = build_edit_plan.build_plan(values)
    assert time_module.perf_counter() - started < 10.0
    assert plan["segments"][-1]["end_time"] == pytest.approx(end_time)
