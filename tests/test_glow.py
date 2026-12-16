from fractions import Fraction

from plan_zoom import glow_filter, plan_zoom


def plan_zoom_input(is_event, glow, is_first=False, frame_count=120):
    return {
        "detections": [None] * 6,
        "transition_frames": 18,
        "is_first": is_first,
        "frame_rate": 30.0,
        "target_width": 1280,
        "target_height": 720,
        "glow_intensity": glow,
        "is_event": is_event,
        "frame_count": frame_count,
        "dissolve_duration": 0,
        "previous_source_video": None,
        "previous_end_time": None,
        "next_source_video": None,
        "next_start_time": None,
    }


def test_glow_filter_off():
    assert glow_filter(0, Fraction(30), 120) is None


def test_glow_filter_shape():
    text = glow_filter(0.6, Fraction(30), 120)
    assert text == "eq=brightness='0.24*max(0,1-n/4)':eval=frame"


def test_glow_filter_stays_within_duration():
    assert "1-n/3)" in glow_filter(0.6, Fraction(24), 120)
    assert "1-n/4)" in glow_filter(0.6, Fraction(30000, 1001), 120)
    assert "1-n/1)" in glow_filter(0.6, Fraction(5), 120)


def test_glow_filter_caps_frames():
    assert "1-n/2" in glow_filter(1, Fraction(60), 2)


def test_plan_glows_only_events():
    event = plan_zoom(plan_zoom_input(is_event=True, glow=0.6))
    plain = plan_zoom(plan_zoom_input(is_event=False, glow=0.6))
    first = plan_zoom(plan_zoom_input(is_event=True, glow=0.6, is_first=True))
    assert event["filter"].endswith(":eval=frame,fps=30")
    assert "eq=" not in plain["filter"]
    assert "eq=" not in first["filter"]


def test_glow_follows_timestamp_reset_after_zoom():
    previous = {
        "bounding_box": {"x": 500, "y": 200, "width": 200, "height": 200},
        "embedding": [1.0, 0.0],
    }
    start = {
        "bounding_box": {"x": 600, "y": 300, "width": 100, "height": 100},
        "embedding": [1.0, 0.0],
    }
    values = {
        **plan_zoom_input(is_event=True, glow=0.6),
        "detections": [
            {"faces": [previous]},
            {"faces": [start]},
            None,
            None,
            None,
            None,
        ],
    }
    chain = plan_zoom(values)["filter"]
    assert "zoompan=" in chain
    assert (
        chain.index("zoompan=")
        < chain.index("setpts=PTS-STARTPTS")
        < chain.index("eq=brightness=")
    )


def test_plan_skips_glow_when_off():
    result = plan_zoom(plan_zoom_input(is_event=True, glow=0))
    assert result["filter"].endswith("setpts=PTS-STARTPTS,fps=30")
