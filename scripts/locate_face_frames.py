import json
import sys


def frame_target(video, start_time, frame_duration):
    return {
        "video": video,
        "start_time": start_time,
        "end_time": start_time + frame_duration,
    }


def locate_face_frames(segment, frame_rate, transition_duration):
    frame_duration = 1.0 / frame_rate
    requested_frames = round(transition_duration * frame_rate)
    transition_frames = min(requested_frames, segment["frame_count"] // 2)
    next_video = (
        segment.get("next_source_video") if transition_frames else None
    )
    transition_end_time = (
        segment["start_time"] + transition_frames * frame_duration
    )
    tail_start_time = (
        segment["end_time"] - (transition_frames + 1) * frame_duration
    )
    previous_end_time = segment["previous_end_time"] or 0.0
    previous_frame_time = max(previous_end_time - frame_duration, 0.0)
    return {
        "transition_frames": transition_frames,
        "targets": [
            frame_target(
                segment["previous_source_video"],
                previous_frame_time,
                frame_duration,
            ),
            frame_target(
                segment["source_video"],
                segment["start_time"],
                frame_duration,
            ),
            frame_target(
                segment["source_video"],
                transition_end_time,
                frame_duration,
            ),
            frame_target(
                next_video and segment["source_video"],
                max(segment["end_time"] - frame_duration, 0.0),
                frame_duration,
            ),
            frame_target(
                next_video,
                segment.get("next_start_time") or 0.0,
                frame_duration,
            ),
            frame_target(
                next_video and segment["source_video"],
                max(tail_start_time, 0.0),
                frame_duration,
            ),
        ],
    }


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    located = locate_face_frames(
        values["segment"],
        values["frame_rate"],
        values["transition_duration"],
    )
    sys.stdout.write(json.dumps(located))


if __name__ == "__main__":
    main()
