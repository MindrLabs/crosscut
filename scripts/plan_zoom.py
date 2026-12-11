import json
import sys
import uuid
from fractions import Fraction
from pathlib import Path

from faces import largest, most_similar
from segments import SEGMENT_DIRECTORY

GLOW_DURATION = 0.15
GLOW_BRIGHTNESS = 0.4


def faces_of(detection):
    return (detection or {}).get("faces") or []


def pick_faces(detections, focus_embedding):
    previous_faces, start_faces, end_faces = [
        faces_of(detection) for detection in detections
    ]
    previous = most_similar(previous_faces, focus_embedding) or largest(
        previous_faces
    )
    start = most_similar(start_faces, previous and previous["embedding"])
    end = most_similar(end_faces, start and start["embedding"])
    return [face and face["bounding_box"] for face in (previous, start, end)]


def center(box):
    return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2


def zoom_filter(
    previous_face,
    start_face,
    end_face,
    transition_frames,
    width,
    height,
    frame_rate,
):
    if not previous_face or not start_face or transition_frames < 1:
        return None

    end_face = end_face or start_face
    start_x, start_y = center(start_face)
    end_x, end_y = center(end_face)
    screen_x, screen_y = center(previous_face)
    crop_height = start_face["height"] * height / previous_face["height"]
    crop_height = min(height, max(crop_height, height * 0.25))
    crop_width = crop_height * width / height

    if crop_width >= width:
        return None

    progress = f"min(1,on/{transition_frames})"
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


def plan_zoom(values):
    width = values["target_width"]
    height = values["target_height"]
    frame_rate = Fraction(values["frame_rate"]).limit_denominator(10000)
    previous_face, start_face, end_face = pick_faces(
        values["detections"], values["focus_embedding"]
    )
    filters = [
        f"fps={frame_rate}",
        f"scale={width}:{height}:force_original_aspect_ratio=increase",
        f"crop={width}:{height}",
        "setsar=1",
    ]

    if not values["is_first"]:
        zoom = zoom_filter(
            previous_face,
            start_face,
            end_face,
            values["transition_frames"],
            width,
            height,
            frame_rate,
        )

        if zoom:
            filters.append(zoom)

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
        "path": f"{SEGMENT_DIRECTORY}/{uuid.uuid4().hex}.mp4",
    }


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    Path(SEGMENT_DIRECTORY).mkdir(parents=True, exist_ok=True)
    sys.stdout.write(json.dumps(plan_zoom(values)))


if __name__ == "__main__":
    main()
