from plan_zoom import plan_zoom


def face(x, y, size):
    return {
        "bounding_box": {"x": x, "y": y, "width": size, "height": size},
        "embedding": [1.0, 0.0],
    }


def plan_zoom_input(last_face, next_face, **values):
    return {
        "detections": [
            None,
            None,
            None,
            {"faces": [last_face]},
            {"faces": [next_face]},
            {"faces": [last_face]},
        ],
        "transition_frames": 18,
        "is_first": False,
        "frame_rate": 30.0,
        "target_width": 1280,
        "target_height": 720,
        "glow_intensity": 0,
        "is_event": False,
        "frame_count": 120,
        "dissolve_duration": 0,
        "previous_source_video": "previous.mp4",
        "previous_end_time": 10.0,
        "next_source_video": "next.mp4",
        "next_start_time": 20.0,
        **values,
    }


def test_punch_in_zooms_tail_toward_bigger_next_face():
    planned = plan_zoom(
        plan_zoom_input(face(600, 300, 100), face(500, 200, 150))
    )
    assert (
        "zoompan=z='1280/(853.3333333333334+(426.66666666666663)"
        "*min(1,(119-on)/18))'" in planned["filter"]
    )


def test_punch_in_stops_at_zoom_limit():
    planned = plan_zoom(
        plan_zoom_input(face(600, 300, 50), face(500, 200, 200))
    )
    assert (
        "zoompan=z='1280/(640.0+(640.0)*min(1,(119-on)/18))'"
        in planned["filter"]
    )


def test_no_punch_in_toward_smaller_next_face():
    planned = plan_zoom(
        plan_zoom_input(face(500, 200, 200), face(600, 300, 100))
    )
    assert "zoompan=" not in planned["filter"]


def test_no_punch_in_without_transition():
    planned = plan_zoom(
        plan_zoom_input(
            face(600, 300, 100), face(500, 200, 200), transition_frames=0
        )
    )
    assert "zoompan=" not in planned["filter"]


def test_dissolve_head_keeps_previous_punch_in():
    values = plan_zoom_input(
        face(600, 300, 100),
        face(500, 200, 200),
        dissolve_duration=0.2,
        detections=[
            {"faces": [face(600, 300, 100)]},
            {"faces": [face(500, 200, 200)]},
            None,
            None,
            None,
            None,
        ],
    )
    head = plan_zoom(values)["overlays"][0]
    assert head["video"] == "previous.mp4"
    assert "zoompan=z='1280/(640.0+(640.0)*0)'" in head["filter"]


def test_punch_in_follows_face_from_tail_start():
    values = plan_zoom_input(face(600, 300, 100), face(500, 200, 150))
    values["detections"][5] = {"faces": [face(400, 300, 100)]}
    planned = plan_zoom(values)
    assert "(650.0+(-200.0)*min(1,(119-on)/18))" in planned["filter"]


def test_incoming_zoom_stops_at_two():
    values = plan_zoom_input(
        face(600, 300, 100),
        face(500, 200, 50),
        detections=[
            {"faces": [face(400, 100, 400)]},
            {"faces": [face(600, 300, 50)]},
            None,
            None,
            None,
            None,
        ],
    )
    planned = plan_zoom(values)
    assert "zoompan=z='1280/(640.0+(640.0)*min(1,on/18))'" in planned["filter"]
