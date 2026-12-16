import json
import shutil
import sys
import uuid
from fractions import Fraction
from pathlib import Path

from faces import largest, most_similar
from segments import SEGMENT_DIRECTORY

GLOW_DURATION = 0.15
GLOW_BRIGHTNESS = 0.4
PIECE_TOLERANCE = 1e-6
ZOOM_LIMIT = 2


def faces_of(detection):
    return (detection or {}).get("faces") or []


def pick_faces(detections):
    previous_faces, start_faces, end_faces = [
        faces_of(detection) for detection in detections
    ]
    previous = largest(previous_faces)
    start = most_similar(start_faces, previous and previous["embedding"])
    end = most_similar(end_faces, start and start["embedding"])
    return [face and face["bounding_box"] for face in (previous, start, end)]


def pick_tail_faces(detections):
    last_faces, next_faces, tail_start_faces = [
        faces_of(detection) for detection in detections
    ]
    last = largest(last_faces)
    embedding = last and last["embedding"]
    next_face = most_similar(next_faces, embedding)
    tail_start_face = most_similar(tail_start_faces, embedding)
    return [
        face and face["bounding_box"]
        for face in (last, next_face, tail_start_face)
    ]


def center(box):
    return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2


def zoom_filter(
    previous_face,
    start_face,
    end_face,
    progress,
    width,
    height,
    frame_rate,
):
    if not previous_face or not start_face:
        return None

    end_face = end_face or start_face
    start_x, start_y = center(start_face)
    end_x, end_y = center(end_face)
    screen_x, screen_y = center(previous_face)
    crop_height = start_face["height"] * height / previous_face["height"]
    crop_height = min(height, max(crop_height, height / ZOOM_LIMIT))
    crop_width = crop_height * width / height

    if crop_width >= width:
        return None

    current_width = f"({crop_width}+({width - crop_width})*{progress})"
    face_x = f"({start_x}+({end_x - start_x})*{progress})"
    face_y = f"({start_y}+({end_y - start_y})*{progress})"
    target_x = f"({screen_x}+({end_x - screen_x})*{progress})"
    target_y = f"({screen_y}+({end_y - screen_y})*{progress})"
    crop_x = f"{face_x}-{target_x}*{current_width}/{width}"
    crop_y = f"{face_y}-{target_y}*{current_width}/{width}"
    visible_height = f"{current_width}*{height / width}"
    return (
        f"zoompan=z='{width}/{current_width}'"
        f":x='max(0,min({width}-{current_width},{crop_x}))'"
        f":y='max(0,min({height}-{visible_height},{crop_y}))'"
        f":d=1:s={width}x{height}:fps={frame_rate}"
    )


def glow_filter(intensity, frame_rate, frame_count):
    if intensity == 0:
        return None

    frames = min(frame_count, max(1, int(GLOW_DURATION * frame_rate)))
    return (
        f"eq=brightness='{GLOW_BRIGHTNESS * intensity:g}"
        f"*max(0,1-n/{frames})':eval=frame"
    )


def cover_filters(size, frame_rate):
    width, height = size
    return [
        f"fps={frame_rate}",
        f"scale={width}:{height}:force_original_aspect_ratio=increase",
        f"crop={width}:{height}",
        "setsar=1",
    ]


def overlay_filter(frame_count, offset, alphas, zoom, size, frame_rate):
    alpha_from, alpha_to = alphas
    alpha_step = (alpha_to - alpha_from) / max(frame_count - 1, 1)
    return ",".join(
        [
            *cover_filters(size, frame_rate),
            *([zoom] if zoom else []),
            f"trim=end_frame={frame_count}",
            f"setpts=PTS-STARTPTS+{offset}/({frame_rate}*TB)",
            "format=yuva420p",
            "geq=lum='p(X,Y)':cb='p(X,Y)':cr='p(X,Y)'"
            f":a='255*({alpha_from:g}+{alpha_step:g}*N)'",
        ]
    )


def overlay(
    video, start_time, frame_count, offset, alphas, zoom, size, frame_rate
):
    alpha_from, alpha_to = alphas
    return {
        "video": video,
        "start_time": start_time,
        "frame_count": frame_count,
        "offset": offset,
        "alpha_from": alpha_from,
        "alpha_to": alpha_to,
        "filter": overlay_filter(
            frame_count, offset, alphas, zoom, size, frame_rate
        ),
    }


def dissolve_overlays(values, zooms, size, frame_rate):
    previous_zoom, next_zoom = zooms
    total = round(values["dissolve_duration"] * frame_rate)
    middle = total // 2
    frame_count = values["frame_count"]
    after = min(total - middle, frame_count // 2)
    before = min(middle, frame_count // 2)
    previous_piece_end_time = values.get("previous_piece_end_time")
    next_piece_start_time = values.get("next_piece_start_time")
    overlays = []

    if (
        not values["is_first"]
        and values["previous_source_video"]
        and after
        and (
            previous_piece_end_time is None
            or values["previous_end_time"] + after / frame_rate
            <= previous_piece_end_time + PIECE_TOLERANCE
        )
    ):
        overlays.append(
            overlay(
                values["previous_source_video"],
                values["previous_end_time"],
                after,
                0,
                (
                    1 - (middle + 0.5) / total,
                    1 - (middle + after - 0.5) / total,
                ),
                previous_zoom,
                size,
                frame_rate,
            )
        )

    if values["next_source_video"] and before:
        start_time = float(values["next_start_time"] - before / frame_rate)

        if start_time >= max(
            0.0,
            (next_piece_start_time or 0.0) - PIECE_TOLERANCE,
        ):
            overlays.append(
                overlay(
                    values["next_source_video"],
                    start_time,
                    before,
                    frame_count - before,
                    (
                        (middle - before + 0.5) / total,
                        (middle - 0.5) / total,
                    ),
                    next_zoom,
                    size,
                    frame_rate,
                )
            )

    return overlays


def plan_zoom(values):
    width = values["target_width"]
    height = values["target_height"]
    frame_rate = Fraction(values["frame_rate"]).limit_denominator(10000)
    detections = values["detections"]
    transition_frames = values["transition_frames"]
    previous_face, start_face, end_face = pick_faces(detections[:3])
    last_face, next_face, tail_start_face = pick_tail_faces(detections[3:])
    filters = cover_filters((width, height), frame_rate)
    previous_zoom = None
    next_zoom = None
    punch_in = None

    if transition_frames >= 1:
        previous_zoom = zoom_filter(
            start_face,
            previous_face,
            previous_face,
            0,
            width,
            height,
            frame_rate,
        )
        next_zoom = zoom_filter(
            last_face, next_face, None, 0, width, height, frame_rate
        )
        punch_in = zoom_filter(
            next_face,
            last_face,
            tail_start_face,
            f"min(1,({values['frame_count'] - 1}-on)/{transition_frames})",
            width,
            height,
            frame_rate,
        )

    if not values["is_first"] and transition_frames >= 1:
        zoom = zoom_filter(
            previous_face,
            start_face,
            end_face,
            f"min(1,on/{transition_frames})",
            width,
            height,
            frame_rate,
        )

        if zoom:
            filters.append(zoom)

    if punch_in:
        filters.append(punch_in)

    filters.append("setpts=PTS-STARTPTS")

    if values["is_event"] and not values["is_first"]:
        glow = glow_filter(
            values["glow_intensity"], frame_rate, values["frame_count"]
        )

        if glow:
            filters.append(glow)

    filters.append(f"fps={frame_rate}")
    return {
        "filter": ",".join(filters),
        "overlays": dissolve_overlays(
            values, (previous_zoom, next_zoom), (width, height), frame_rate
        ),
        "path": f"{SEGMENT_DIRECTORY}/{uuid.uuid4().hex}.mp4",
    }


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    Path(SEGMENT_DIRECTORY).mkdir(parents=True, exist_ok=True)
    frames = [frame for frame in values["frames"] if frame]

    try:
        planned = plan_zoom(values)
    finally:
        for directory in {Path(frame).parent for frame in frames}:
            shutil.rmtree(directory, ignore_errors=True)

    sys.stdout.write(json.dumps(planned))


if __name__ == "__main__":
    main()
