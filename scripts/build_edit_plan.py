import json
import sys

import numpy as np
from sampling import ANALYSIS_FRAME_RATE

BEATS_PER_BAR = 4
LOCAL_BEATS = 16
EVENT_FLOORS = {"zoom": 0.05, "pan": 0.15, "score": 0.3}
QUIET_SECONDS = 1.0
QUIET_RATIO = 0.5
EVENT_GAP = 2.0
MAXIMUM_STEP = 1.5 / ANALYSIS_FRAME_RATE + 1e-6


def group_faces(targets, scores, tracks):
    series = [[] for _ in tracks]

    for target, chunk_scores in zip(targets, scores, strict=True):
        series[target["camera"]].extend(chunk_scores or [])

    return [
        sorted(samples, key=lambda sample: sample["time"])
        for samples in series
    ]


def covering_piece(track, start_time, end_time):
    for piece in track:
        if piece["start_time"] <= start_time and end_time <= piece["end_time"]:
            return piece

    return None


def pick_source(tracks, next_index, previous_index, start_time, end_time):
    count = len(tracks)
    order = [(next_index + step) % count for step in range(count)]
    order = [index for index in order if index != previous_index]
    order.append(previous_index)

    for index in order:
        if index is None:
            continue

        piece = covering_piece(tracks[index], start_time, end_time)

        if piece:
            return index, piece

    return 0, tracks[0][0]


def runs(values):
    grouped = []

    for sample in values:
        if (
            grouped
            and sample["time"] - grouped[-1][-1]["time"] <= MAXIMUM_STEP
        ):
            grouped[-1].append(sample)
        else:
            grouped.append([sample])

    return grouped


def smooth(values, key):
    smoothed = []

    for run in runs(values):
        if len(run) < 2:
            continue

        padded = np.pad([sample[key] for sample in run], 1, mode="edge")
        medians = np.median(
            np.stack([padded[:-2], padded[1:-1], padded[2:]]), axis=0
        )
        smoothed.extend(
            {"time": sample["time"], key: float(median)}
            for sample, median in zip(run, medians, strict=True)
        )

    return smoothed


def event_onsets(values, key, threshold):
    onsets = []
    start = 0

    for index, sample in enumerate(values):
        while sample["time"] - values[start]["time"] > QUIET_SECONDS + 1e-6:
            start += 1

        preceding = [earlier[key] for earlier in values[start:index]]

        if preceding:
            quiet = max(preceding) <= QUIET_RATIO * threshold
        else:
            quiet = index > 0

        if quiet and sample[key] >= threshold:
            onsets.append({"time": sample["time"], "score": sample[key]})

    return onsets


def spaced(events):
    kept = []

    for event in sorted(
        events, key=lambda event: (-event["score"], event["time"])
    ):
        if all(
            abs(event["time"] - other["time"]) >= EVENT_GAP for other in kept
        ):
            kept.append(event)

    return sorted(kept, key=lambda event: event["time"])


def camera_events(motion, faces, sensitivity):
    rank = 95.0 - sensitivity * 45.0
    zooms = smooth(
        [
            {"time": sample["time"], "zoom": max(sample["zoom"], 0.0)}
            for sample in motion
        ],
        "zoom",
    )
    pans = smooth(
        [
            {"time": sample["time"], "pan": abs(sample["pan"])}
            for sample in motion
        ],
        "pan",
    )
    scores = smooth(faces, "score")
    series = [
        (zooms, "zoom", [zoom["zoom"] for zoom in zooms if zoom["zoom"] > 0]),
        (pans, "pan", [pan["pan"] for pan in pans]),
        (scores, "score", [score["score"] for score in scores]),
    ]
    events = []

    for samples, key, values in series:
        if not values:
            continue

        threshold = max(float(np.percentile(values, rank)), EVENT_FLOORS[key])
        events.extend(
            {"time": onset["time"], "score": onset["score"] / threshold}
            for onset in event_onsets(samples, key, threshold)
        )

    return spaced(events)


def event_score(events, beat_time, beat_duration):
    scores = [
        event["score"]
        for event in events
        if abs(event["time"] - beat_time) <= beat_duration / 2
    ]
    return max(scores, default=None)


def build_plan(values):
    start_time = values["start_time"]
    end_time = values["end_time"]
    frame_rate = values["frame_rate"]
    tracks = values["tracks"]
    videos = values["videos"]
    beat_duration = values["beat_duration"]
    minimum_bars = max(1, values["min_bars"])
    maximum_bars = max(minimum_bars, values["max_bars"])
    bar_duration = BEATS_PER_BAR * beat_duration
    half_frame = 0.5 / frame_rate
    minimum_gap = minimum_bars * bar_duration - half_frame
    maximum_gap = maximum_bars * bar_duration + half_frame
    minimum_bar = bar_duration - half_frame
    beats = sorted(values["beats"], key=lambda beat: beat["time"])
    events = [
        camera_events(motion, faces, values["sensitivity"])
        for motion, faces in zip(
            values["motion"], values["faces"], strict=True
        )
    ]

    def snap(time):
        frames = round((time - start_time) * frame_rate)
        return start_time + frames / frame_rate

    def accent(index):
        nearby = beats[max(0, index - LOCAL_BEATS) : index + LOCAL_BEATS + 1]
        window = sorted(beat["strength"] for beat in nearby)
        return beats[index]["strength"] - window[len(window) // 2]

    def candidate(index, current):
        cut_time = snap(beats[index]["time"])
        source_index, piece = pick_source(
            tracks, current + 1, current, cut_time, cut_time + minimum_gap
        )
        return {
            "index": index,
            "time": cut_time,
            "source_index": source_index,
            "piece": piece,
            "score": (
                None
                if source_index == current
                else event_score(events[source_index], cut_time, beat_duration)
            ),
        }

    scores = [accent(index) for index in range(len(beats))]
    source_index, piece = pick_source(
        tracks, 0, None, start_time, start_time + minimum_gap
    )
    cuts = [
        {
            "time": start_time,
            "source_index": source_index,
            "piece": piece,
            "is_event": False,
        }
    ]

    while True:
        current = cuts[-1]
        previous = current["time"]
        piece_end = current["piece"]["end_time"]
        window = [
            index
            for index, beat in enumerate(beats)
            if previous + minimum_gap <= beat["time"] <= previous + maximum_gap
            and end_time - beat["time"] >= minimum_gap
        ]

        if not window:
            break

        clipped = [
            index
            for index in window
            if snap(beats[index]["time"]) <= piece_end
        ]
        shortened = [
            index
            for index, beat in enumerate(beats)
            if previous + minimum_bar <= beat["time"]
            and snap(beat["time"]) <= piece_end
            and end_time - beat["time"] >= minimum_gap
        ]

        if clipped:
            candidates = [
                candidate(index, current["source_index"]) for index in clipped
            ]
            event_candidates = [
                item for item in candidates if item["score"] is not None
            ]

            if event_candidates:
                best = max(event_candidates, key=lambda item: item["score"])
            else:
                best = max(candidates, key=lambda item: scores[item["index"]])
        elif shortened:
            best = {
                **candidate(shortened[-1], current["source_index"]),
                "score": None,
            }
        else:
            index = max(window, key=lambda index: scores[index])
            before = cuts[-2]["source_index"] if len(cuts) > 1 else None
            source_index, current["piece"] = pick_source(
                tracks,
                0 if before is None else before + 1,
                before,
                previous,
                snap(beats[index]["time"]),
            )

            if source_index != current["source_index"]:
                current["source_index"] = source_index
                current["is_event"] = False

            best = {
                **candidate(index, current["source_index"]),
                "score": None,
            }

        cuts.append(
            {
                "time": best["time"],
                "source_index": best["source_index"],
                "piece": best["piece"],
                "is_event": best["score"] is not None,
            }
        )

    last = cuts[-1]
    before = cuts[-2]["source_index"] if len(cuts) > 1 else None
    source_index, last["piece"] = pick_source(
        tracks, last["source_index"], before, last["time"], end_time
    )

    if source_index != last["source_index"]:
        last["source_index"] = source_index
        last["is_event"] = False

    ends = [cut["time"] for cut in cuts[1:]] + [end_time]
    plan_segments = []

    for index, (cut, segment_end) in enumerate(zip(cuts, ends, strict=True)):
        segment_start = cut["time"]
        source_index = cut["source_index"]
        piece = cut["piece"]
        previous_segment = plan_segments[-1] if plan_segments else {}
        plan_segments.append(
            {
                "index": index,
                "start_time": segment_start + piece["delay"],
                "end_time": segment_end + piece["delay"],
                "frame_count": round(
                    (segment_end - segment_start) * frame_rate
                ),
                "source_index": source_index,
                "source_video": videos[source_index],
                "previous_source_video": previous_segment.get("source_video"),
                "previous_end_time": previous_segment.get("end_time"),
                "is_first": index == 0,
                "is_event": cut["is_event"],
            }
        )

    return {
        "segments": plan_segments,
        "soundtrack": {
            "source_video": videos[0],
            "start_time": start_time,
            "end_time": end_time,
        },
        "frame_rate": frame_rate,
        "focus_embedding": values["focus_embedding"],
        "target_width": values["target_width"],
        "target_height": values["target_height"],
    }


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    faces = group_faces(values["targets"], values["scores"], values["tracks"])
    sys.stdout.write(json.dumps(build_plan({**values, "faces": faces})))


if __name__ == "__main__":
    main()
