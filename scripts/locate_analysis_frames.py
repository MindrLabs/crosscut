import json
import sys

CHUNK_SECONDS = 10.0


def locate_analysis_frames(videos, tracks, beats, start_time, end_time):
    targets = []
    cameras = zip(videos, tracks, strict=True)
    beat_times = sorted(beat["time"] for beat in beats)

    for camera, (video, pieces) in enumerate(cameras):
        for piece in pieces:
            low = max(start_time, piece["start_time"])
            high = min(end_time, piece["end_time"])
            delay = piece["delay"]

            while high - low > 1e-6:
                chunk_end = min(low + CHUNK_SECONDS, high)
                chunk_beat_times = [
                    time + delay
                    for time in beat_times
                    if low <= time < chunk_end
                ]

                if chunk_beat_times:
                    targets.append(
                        {
                            "camera": camera,
                            "video": video,
                            "start_time": low + delay,
                            "end_time": chunk_end + delay,
                            "delay": delay,
                            "beat_times": chunk_beat_times,
                        }
                    )

                low = chunk_end

    return targets


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    targets = locate_analysis_frames(
        values["videos"],
        values["tracks"],
        values["beats"],
        values["start_time"],
        values["end_time"],
    )
    sys.stdout.write(json.dumps({"targets": targets}))


if __name__ == "__main__":
    main()
