import bisect
import itertools
import json
import math
import sys

import numpy as np
from sampling import ANALYSIS_FRAME_RATE
from score_frames import quantize

BEATS_PER_BAR = 4
LOCAL_BEATS = 16
EVENT_FLOORS = {"zoom": 0.05, "pan": 0.15, "score": 0.3}
QUIET_SECONDS = 1.0
QUIET_RATIO = 0.5
EVENT_GAP = 2.0
MOTION_STEP = 1.0 / ANALYSIS_FRAME_RATE
GAP_STEPS = 1.5
FACELESS_RANK = 0.25
ONE_SIDED_RANK = 0.75
UNMATCHED_RANK = 0.5
FACE_PARTS = 2
LAYOUT_PARTS = 4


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


def runs(values, step):
    grouped = []
    maximum_gap = GAP_STEPS * step + 1e-6

    for sample in values:
        if grouped and sample["time"] - grouped[-1][-1]["time"] <= maximum_gap:
            grouped[-1].append(sample)
        else:
            grouped.append([sample])

    return grouped


def smooth(values, key, step):
    smoothed = []

    for run in runs(values, step):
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


def event_peak(values, key, onset_time, threshold):
    peak = None
    last_time = onset_time

    for sample in values:
        if sample["time"] < onset_time:
            continue

        if sample["time"] - last_time > QUIET_SECONDS + 1e-6:
            break

        last_time = sample["time"]

        if peak is None or sample[key] > peak[key]:
            peak = sample

        if sample[key] <= QUIET_RATIO * threshold:
            break

    return peak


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


def event_series(motion, faces, sensitivity, beat_duration):
    rank = 95.0 - sensitivity * 45.0
    zooms = smooth(
        [
            {"time": sample["time"], "zoom": max(sample["zoom"], 0.0)}
            for sample in motion
        ],
        "zoom",
        MOTION_STEP,
    )
    pans = smooth(
        [
            {"time": sample["time"], "pan": abs(sample["pan"])}
            for sample in motion
        ],
        "pan",
        MOTION_STEP,
    )
    scores = smooth(faces, "score", beat_duration)
    series = [
        (zooms, "zoom", [zoom["zoom"] for zoom in zooms if zoom["zoom"] > 0]),
        (pans, "pan", [pan["pan"] for pan in pans]),
        (scores, "score", [score["score"] for score in scores]),
    ]
    return [
        (
            samples,
            key,
            max(float(np.percentile(values, rank)), EVENT_FLOORS[key]),
        )
        for samples, key, values in series
        if values
    ]


def shot_cut_between(shot_cuts, low, high):
    return any(low <= shot_cut <= high for shot_cut in shot_cuts)


def touches_shot_cut(event, shot_cuts, reach):
    return shot_cut_between(
        shot_cuts, event["time"] - reach, event["peak_time"]
    )


def series_events(series, shot_cuts=(), reach=0.0):
    events = []

    for samples, key, threshold in series:
        for onset in event_onsets(samples, key, threshold):
            peak = event_peak(samples, key, onset["time"], threshold)
            events.append(
                {
                    "time": onset["time"],
                    "peak_time": peak["time"],
                    "score": peak[key] / threshold,
                }
            )

    return spaced(
        [
            event
            for event in events
            if not touches_shot_cut(event, shot_cuts, reach)
        ]
    )


def event_score(events, start_time, beat_time, beat_duration):
    scores = [
        event["score"]
        for event in events
        if start_time <= event["time"]
        and beat_time - beat_duration < event["peak_time"] <= beat_time
    ]
    return max(scores, default=None)


def ranker(values):
    pool = sorted(values)

    def rank(value):
        if not pool:
            return 0.5

        below = bisect.bisect_left(pool, value)
        equal = bisect.bisect_right(pool, value) - below
        return (below + equal / 2) / len(pool)

    return rank


def visible_face(face, aspect, target_aspect):
    if face is None:
        return None

    x, y = face["x"], face["y"]
    width, height = face["width"], face["height"]

    if aspect > target_aspect:
        share = target_aspect / aspect
        x = (x - (1 - share) / 2) / share
        width /= share
    else:
        share = aspect / target_aspect
        y = (y - (1 - share) / 2) / share
        height /= share

    if not (0 <= x + width / 2 <= 1 and 0 <= y + height / 2 <= 1):
        return None

    return {"x": x, "y": y, "width": width, "height": height}


def sample_time(sample):
    return sample["time"]


def samples_between(samples, start_time, end_time):
    low = bisect.bisect_left(samples, start_time, key=sample_time)
    high = bisect.bisect_right(samples, end_time, key=sample_time)
    return samples[low:high]


def same_shot_nearest(samples, time, reach, shot_cuts):
    closest = None

    for sample in samples_between(samples, time - reach, time + reach):
        low, high = sorted((sample["time"], time))

        if any(low < shot_cut < high for shot_cut in shot_cuts):
            continue

        if closest is None or abs(sample["time"] - time) < abs(
            closest["time"] - time
        ):
            closest = sample

    return closest


def face_layout(faces, aspect, target_aspect):
    visible = [
        face
        for face in (
            visible_face(face, aspect, target_aspect) for face in faces
        )
        if face is not None and face["width"] * face["height"] > 0
    ]

    if not visible:
        return None

    left = min(face["x"] for face in visible)
    top = min(face["y"] for face in visible)
    right = max(face["x"] + face["width"] for face in visible)
    bottom = max(face["y"] + face["height"] for face in visible)
    return {
        "count": len(visible),
        "area": sum(
            math.log(face["width"] * face["height"]) for face in visible
        )
        / len(visible),
        "hull": {
            "x": left,
            "y": top,
            "width": right - left,
            "height": bottom - top,
        },
    }


def continuity(outgoing, incoming):
    if outgoing is None or incoming is None:
        return None

    outgoing_area = outgoing["width"] * outgoing["height"]
    incoming_area = incoming["width"] * incoming["height"]

    if outgoing_area <= 0 or incoming_area <= 0:
        return None

    distance = math.hypot(
        incoming["x"]
        + incoming["width"] / 2
        - outgoing["x"]
        - outgoing["width"] / 2,
        incoming["y"]
        + incoming["height"] / 2
        - outgoing["y"]
        - outgoing["height"] / 2,
    )
    return (
        quantize(abs(math.log(incoming_area / outgoing_area))),
        quantize(distance),
    )


def layout_distance(outgoing, incoming):
    return (
        quantize(abs(incoming["count"] - outgoing["count"])),
        quantize(abs(incoming["area"] - outgoing["area"])),
    ) + continuity(outgoing["hull"], incoming["hull"])


def pan_vector(motion, start_time, end_time):
    inside = [
        sample
        for sample in samples_between(motion, start_time, end_time)
        if "pan_x" in sample and "pan_y" in sample
    ]

    if not inside:
        return None

    return (
        sum(sample["pan_x"] for sample in inside) / len(inside),
        sum(sample["pan_y"] for sample in inside) / len(inside),
    )


def opposite_pans(
    outgoing_pan, incoming_pan, outgoing_threshold, incoming_threshold
):
    if outgoing_pan is None or incoming_pan is None:
        return False

    return (
        math.hypot(*outgoing_pan) >= outgoing_threshold
        and math.hypot(*incoming_pan) >= incoming_threshold
        and outgoing_pan[0] * incoming_pan[0]
        + outgoing_pan[1] * incoming_pan[1]
        < 0
    )


def cut_grid(beats, beat_duration):
    points = [
        {"time": beat["time"], "beat": index}
        for index, beat in enumerate(beats)
    ]
    points.extend(
        {"time": (earlier["time"] + later["time"]) / 2, "beat": None}
        for earlier, later in itertools.pairwise(beats)
        if later["time"] - earlier["time"] <= GAP_STEPS * beat_duration
    )
    return sorted(points, key=sample_time)


def accents(beats):
    values = []

    for index, beat in enumerate(beats):
        nearby = beats[max(0, index - LOCAL_BEATS) : index + LOCAL_BEATS + 1]
        window = sorted(other["strength"] for other in nearby)
        values.append(beat["strength"] - window[len(window) // 2])

    return values


def highlight_key(event, accent):
    if event is not None:
        return (1, event)

    if accent is not None:
        return (0, accent)

    return None


def add_cost(cost, relaxed, repeated, highlight, continuity, rotation):
    return (
        cost[0] + relaxed,
        cost[1] + repeated,
        cost[2] - highlight,
        cost[3] - continuity,
        cost[4] + rotation,
    )


def rank_points(rank):
    return round((rank - 0.5) * 10000)


def previous_order(item):
    return (item[1]["cost"], -1 if item[0] is None else item[0])


def plan_cuts(values):
    start_time = values["start_time"]
    end_time = values["end_time"]
    frame_rate = values["frame_rate"]
    tracks = values["tracks"]
    beat_duration = values["beat_duration"]
    cameras = range(len(tracks))
    minimum_bars = max(1, values["min_bars"])
    maximum_bars = max(minimum_bars, values["max_bars"])
    bar_duration = BEATS_PER_BAR * beat_duration
    half_frame = 0.5 / frame_rate
    minimum_gap = minimum_bars * bar_duration - half_frame
    maximum_gap = maximum_bars * bar_duration + half_frame
    minimum_bar = bar_duration - half_frame
    half_beat = beat_duration / 2
    target_aspect = values["target_width"] / values["target_height"]
    beats = sorted(values["beats"], key=sample_time)
    beat_accents = accents(beats)
    points = cut_grid(beats, beat_duration)
    times = [point["time"] for point in points]
    cut_times = [
        start_time + round((time - start_time) * frame_rate) / frame_rate
        for time in times
    ]
    series = [
        event_series(motion, faces, values["sensitivity"], beat_duration)
        for motion, faces in zip(
            values["motion"], values["faces"], strict=True
        )
    ]
    shot_cuts = values.get("shot_cuts") or [[] for _ in tracks]
    events = [
        series_events(camera_series, camera_cuts, beat_duration)
        for camera_series, camera_cuts in zip(series, shot_cuts, strict=True)
    ]
    thresholds = [
        {key: threshold for _, key, threshold in camera_series}
        for camera_series in series
    ]

    def faces_of(camera, index):
        sample = same_shot_nearest(
            values["faces"][camera], times[index], half_beat, shot_cuts[camera]
        )

        if sample is None or sample.get("aspect") is None:
            return None, None

        aspect = sample["aspect"]
        face = sample.get("face")
        faces = sample.get("faces")

        if faces is None:
            faces = [face] if face else []

        return (
            visible_face(face, aspect, target_aspect),
            face_layout(faces, aspect, target_aspect),
        )

    point_indexes = range(len(points))
    sampled = [
        [faces_of(camera, index) for index in point_indexes]
        for camera in cameras
    ]
    faces_at = [[face for face, _ in row] for row in sampled]
    layouts_at = [[layout for _, layout in row] for row in sampled]
    pans_before = [
        [
            pan_vector(
                values["motion"][camera],
                times[index] - half_beat,
                times[index],
            )
            for index in point_indexes
        ]
        for camera in cameras
    ]
    pans_after = [
        [
            pan_vector(
                values["motion"][camera],
                times[index],
                times[index] + half_beat,
            )
            for index in point_indexes
        ]
        for camera in cameras
    ]
    pan_limits = [
        thresholds[camera].get("pan", math.inf) for camera in cameras
    ]
    incoming_pieces = [
        [
            covering_piece(
                tracks[camera],
                cut_times[index],
                cut_times[index] + minimum_gap,
            )
            for index in point_indexes
        ]
        for camera in cameras
    ]
    point_accents = [
        None if point["beat"] is None else beat_accents[point["beat"]]
        for point in points
    ]
    highlight_keys = []

    for camera in cameras:
        for index in point_indexes:
            key = highlight_key(
                event_score(
                    events[camera], -math.inf, times[index], half_beat
                ),
                point_accents[index],
            )

            if key is not None:
                highlight_keys.append(key)

    highlight_rank = ranker(highlight_keys)
    links = {}

    for index in point_indexes:
        for camera in cameras:
            for incoming in cameras:
                if incoming == camera:
                    continue

                outgoing_layout = layouts_at[camera][index]
                incoming_layout = layouts_at[incoming][index]
                face_link = continuity(
                    faces_at[camera][index], faces_at[incoming][index]
                )
                layout = (
                    None
                    if outgoing_layout is None or incoming_layout is None
                    else layout_distance(outgoing_layout, incoming_layout)
                )
                faceless = outgoing_layout is None and incoming_layout is None
                links[(index, camera, incoming)] = (
                    face_link,
                    layout,
                    faceless,
                )

    face_ranks = [
        ranker([link[part] for link, _, _ in links.values() if link])
        for part in range(FACE_PARTS)
    ]
    layout_ranks = [
        ranker([layout[part] for _, layout, _ in links.values() if layout])
        for part in range(LAYOUT_PARTS)
    ]

    def part_ranks(face_link, layout, faceless):
        if layout is None:
            missing = FACELESS_RANK if faceless else ONE_SIDED_RANK
            return [missing] * (FACE_PARTS + LAYOUT_PARTS)

        face_parts = (
            [UNMATCHED_RANK] * FACE_PARTS
            if face_link is None
            else [
                rank(face_link[part]) for part, rank in enumerate(face_ranks)
            ]
        )
        return face_parts + [
            rank(layout[part]) for part, rank in enumerate(layout_ranks)
        ]

    averages = {
        key: sum(1 - rank for rank in part_ranks(*link))
        / (FACE_PARTS + LAYOUT_PARTS)
        for key, link in links.items()
    }
    average_rank = ranker(list(averages.values()))

    def continuity_rank(index, camera, incoming):
        return average_rank(averages[(index, camera, incoming)])

    shot_cut_margin = MOTION_STEP / 2
    shot_cut_reach = beat_duration + shot_cut_margin
    shot_cuts_before = [
        [
            shot_cut_between(
                shot_cuts[camera],
                times[index] - shot_cut_reach,
                times[index] + shot_cut_margin,
            )
            for index in point_indexes
        ]
        for camera in cameras
    ]
    shot_cuts_after = [
        [
            shot_cut_between(
                shot_cuts[camera],
                times[index] - shot_cut_margin,
                times[index] + shot_cut_reach,
            )
            for index in point_indexes
        ]
        for camera in cameras
    ]

    def conflicts(index, camera, incoming):
        if shot_cuts_before[camera][index] or shot_cuts_after[incoming][index]:
            return True

        return opposite_pans(
            pans_before[camera][index],
            pans_after[incoming][index],
            pan_limits[camera],
            pan_limits[incoming],
        )

    def edge_key(cut_time, camera, index):
        return highlight_key(
            event_score(events[camera], cut_time, times[index], half_beat),
            point_accents[index],
        )

    def usable(cut_time, camera, indexes):
        return [
            (index, key)
            for index in indexes
            if end_time - times[index] >= minimum_gap
            and covering_piece(tracks[camera], cut_time, cut_times[index])
            and (key := edge_key(cut_time, camera, index)) is not None
        ]

    def reachable(index):
        return any(
            incoming_pieces[incoming][index] is not None
            for incoming in cameras
        )

    def bridge(time, cut_time, camera):
        piece = covering_piece(tracks[camera], cut_time, cut_time)

        if piece is None:
            return []

        resume = next(
            (
                index
                for index in range(
                    bisect.bisect_left(
                        times, max(time + minimum_bar, piece["end_time"])
                    ),
                    len(points),
                )
                if points[index]["beat"] is not None
                and end_time - times[index] >= minimum_gap
                and reachable(index)
            ),
            None,
        )

        if resume is None:
            return []

        key = edge_key(cut_time, camera, resume)
        relaxed = 1 + int(times[resume] - time > maximum_gap)
        return [] if key is None else [(resume, relaxed, key)]

    def strict_targets(time, cut_time, camera):
        low = bisect.bisect_left(times, time + minimum_gap)
        high = bisect.bisect_right(times, time + maximum_gap)
        hard = usable(cut_time, camera, range(low, high))

        if hard:
            return [(index, 0, key) for index, key in hard]

        if any(
            end_time - times[index] >= minimum_gap
            for index in range(low, high)
        ):
            short = range(bisect.bisect_left(times, time + minimum_bar), low)
            return [
                (index, 1, key)
                for index, key in usable(cut_time, camera, short)
            ]

        beyond = next(
            (
                index
                for index in range(high, len(points))
                if points[index]["beat"] is not None
                and end_time - times[index] >= minimum_gap
            ),
            None,
        )

        return [
            (index, 1, key)
            for index, key in usable(
                cut_time, camera, [] if beyond is None else [beyond]
            )
        ]

    def targets(time, cut_time, camera):
        found = strict_targets(time, cut_time, camera)

        if any(reachable(index) for index, _, _ in found):
            return found

        return bridge(time, cut_time, camera)

    states = {}

    for camera in cameras:
        if covering_piece(
            tracks[camera], start_time, start_time + minimum_gap
        ):
            states[(-1, camera)] = {
                None: {
                    "cost": (0, 0, 0, 0, camera),
                    "back": None,
                    "is_event": False,
                }
            }

    for index in range(-1, len(points)):
        time = start_time if index < 0 else times[index]
        cut_time = start_time if index < 0 else cut_times[index]

        for camera in cameras:
            entry = states.get((index, camera))

            if not entry:
                continue

            ordered = sorted(entry.items(), key=previous_order)

            for target, relaxed_target, key in targets(time, cut_time, camera):
                highlight = highlight_rank(key)

                for incoming in cameras:
                    if incoming_pieces[incoming][target] is None:
                        continue

                    same = incoming == camera
                    relaxed = int(
                        relaxed_target
                        or same
                        or conflicts(target, camera, incoming)
                    )
                    score = (
                        (0, 0)
                        if same
                        else (
                            rank_points(highlight),
                            rank_points(
                                continuity_rank(target, camera, incoming)
                            ),
                        )
                    )
                    rotation = (incoming - camera - 1) % len(tracks)

                    if same:
                        choices = [
                            (
                                previous,
                                previous,
                                add_cost(
                                    state["cost"],
                                    relaxed,
                                    int(previous == incoming),
                                    *score,
                                    rotation,
                                ),
                            )
                            for previous, state in ordered
                        ]
                    else:
                        previous, state = ordered[0]
                        cost = add_cost(
                            state["cost"],
                            relaxed,
                            int(previous == incoming),
                            *score,
                            rotation,
                        )

                        if previous == incoming and len(ordered) > 1:
                            other_previous, other_state = ordered[1]
                            other = add_cost(
                                other_state["cost"],
                                relaxed,
                                0,
                                *score,
                                rotation,
                            )

                            if other < cost:
                                previous, cost = other_previous, other

                        choices = [(camera, previous, cost)]

                    target_entry = states.setdefault((target, incoming), {})

                    for earlier, previous, cost in choices:
                        existing = target_entry.get(earlier)

                        if existing is None or cost < existing["cost"]:
                            target_entry[earlier] = {
                                "cost": cost,
                                "back": (index, camera, previous),
                                "is_event": key[0] == 1 and not relaxed,
                            }

    best = None

    for (index, camera), entry in sorted(states.items()):
        time = start_time if index < 0 else times[index]
        cut_time = start_time if index < 0 else cut_times[index]

        if not covering_piece(tracks[camera], cut_time, cut_time):
            continue

        too_long = int(end_time - time > maximum_gap)
        relaxed = int(not covering_piece(tracks[camera], cut_time, end_time))

        for previous, state in sorted(entry.items(), key=previous_order):
            cost = (too_long, *add_cost(state["cost"], relaxed, 0, 0, 0, 0))

            if best is None or cost < best[0]:
                best = (cost, (index, camera, previous))

    if best is None:
        return [
            {
                "time": start_time,
                "source_index": 0,
                "piece": tracks[0][0],
                "is_event": False,
            }
        ]

    print(
        f"cut plan used {best[0][1]} relaxed edges",
        file=sys.stderr,
    )

    chain = []
    node = best[1]

    while node is not None:
        index, camera, previous = node
        state = states[(index, camera)][previous]
        chain.append((index, camera, state["is_event"]))
        node = state["back"]

    chain.reverse()
    starts = [
        start_time if index < 0 else cut_times[index] for index, _, _ in chain
    ]
    ends = starts[1:] + [end_time]
    return [
        {
            "time": cut_start,
            "source_index": camera,
            "piece": covering_piece(tracks[camera], cut_start, cut_end)
            or covering_piece(tracks[camera], cut_start, cut_start),
            "is_event": is_event,
        }
        for (_, camera, is_event), cut_start, cut_end in zip(
            chain, starts, ends, strict=True
        )
    ]


def build_plan(values):
    start_time = values["start_time"]
    end_time = values["end_time"]
    frame_rate = values["frame_rate"]
    source_videos = values["source_videos"]
    cuts = plan_cuts(values)
    ends = [cut["time"] for cut in cuts[1:]] + [end_time]
    plan_segments = []
    piece_start_times = []
    previous_piece_end_time = None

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
                "source_video": source_videos[source_index],
                "previous_source_video": previous_segment.get("source_video"),
                "previous_end_time": previous_segment.get("end_time"),
                "previous_piece_end_time": previous_piece_end_time,
                "is_first": index == 0,
                "is_event": cut["is_event"],
            }
        )
        piece_start_times.append(piece["start_time"] + piece["delay"])
        previous_piece_end_time = piece["end_time"] + piece["delay"]

    for (current, following), next_piece_start_time in zip(
        itertools.pairwise(plan_segments), piece_start_times[1:], strict=True
    ):
        current["next_source_video"] = following["source_video"]
        current["next_start_time"] = following["start_time"]
        current["next_piece_start_time"] = next_piece_start_time

    plan_segments[-1]["next_source_video"] = None
    plan_segments[-1]["next_start_time"] = None
    plan_segments[-1]["next_piece_start_time"] = None
    return {
        "segments": plan_segments,
        "soundtrack": {
            "source_video": source_videos[0],
            "start_time": start_time,
            "end_time": end_time,
        },
        "frame_rate": frame_rate,
        "target_width": values["target_width"],
        "target_height": values["target_height"],
    }


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    faces = group_faces(values["targets"], values["scores"], values["tracks"])
    sys.stdout.write(json.dumps(build_plan({**values, "faces": faces})))


if __name__ == "__main__":
    main()
