import json
import sys

import numpy as np
from audio import load_samples

SAMPLE_RATE = 8000
WINDOW_SECONDS = 3.0
WINDOW_STEP = 1.0
MATCH_THRESHOLD = 0.5
CONTINUITY_MARGIN = 0.1
DELAY_TOLERANCE = 0.03


def track_delays(reference, target):
    window_size = int(WINDOW_SECONDS * SAMPLE_RATE)
    fft_size = 1 << int(np.ceil(np.log2(len(target) + window_size)))
    target_spectrum = np.fft.rfft(target, fft_size)
    squares = target.astype(np.float64) ** 2
    energy = np.concatenate([[0.0], np.cumsum(squares)])
    valid = len(target) - window_size + 1
    window_sums = energy[window_size : window_size + valid] - energy[:valid]
    window_energy = np.sqrt(np.maximum(window_sums, 1e-9))
    quiet = window_energy < 0.3 * np.median(window_energy)
    matches = []
    previous_delay = None
    last_time = len(reference) / SAMPLE_RATE - WINDOW_SECONDS

    for time in np.arange(0.0, last_time, WINDOW_STEP):
        start = int(time * SAMPLE_RATE)
        window = reference[start : start + window_size]
        window_norm = np.linalg.norm(window)

        if window_norm == 0:
            continue

        spectrum = np.conj(np.fft.rfft(window, fft_size)) * target_spectrum
        correlation = np.fft.irfft(spectrum, fft_size)[:valid]
        scores = correlation / (window_norm * window_energy)
        scores[quiet] = -1.0
        best = int(np.argmax(scores))

        if previous_delay is not None:
            center = int(round((time + previous_delay) * SAMPLE_RATE))
            low = max(center - int(0.05 * SAMPLE_RATE), 0)
            high = min(center + int(0.05 * SAMPLE_RATE), valid - 1)

            if low <= high:
                local = low + int(np.argmax(scores[low : high + 1]))

                if scores[local] >= scores[best] - CONTINUITY_MARGIN:
                    best = local

        if scores[best] < MATCH_THRESHOLD:
            continue

        delay = best / SAMPLE_RATE - time
        matches.append((float(time), float(delay)))
        previous_delay = delay

    return matches


def build_pieces(matches):
    pieces = []

    for time, delay in matches:
        piece = pieces[-1] if pieces else None
        continues = (
            piece
            and abs(piece["delay"] - delay) <= DELAY_TOLERANCE
            and time - piece["end_time"] <= WINDOW_STEP + 1e-6
        )

        if continues:
            piece["end_time"] = time
            piece["delays"].append(delay)
        else:
            pieces.append(
                {
                    "start_time": time,
                    "end_time": time,
                    "delay": delay,
                    "delays": [delay],
                }
            )

    return [
        {
            "start_time": piece["start_time"],
            "end_time": piece["end_time"] + WINDOW_SECONDS,
            "delay": float(np.median(piece["delays"])),
        }
        for piece in pieces
        if piece["end_time"] - piece["start_time"] >= 2 * WINDOW_STEP
    ]


def synchronize(paths):
    if len(paths) < 2:
        raise SystemExit(
            "A cross-cut needs at least two cameras that could"
            " be downloaded or read."
        )

    samples = [load_samples(path, SAMPLE_RATE) for path in paths]
    samples = [source - source.mean() for source in samples]
    reference = samples[0]
    duration = len(reference) / SAMPLE_RATE
    tracks = [[{"start_time": 0.0, "end_time": duration, "delay": 0.0}]]

    for target in samples[1:]:
        tracks.append(build_pieces(track_delays(reference, target)))

    covered = [piece for track in tracks[1:] for piece in track]

    if not covered:
        raise SystemExit(
            "No camera shares the reference camera's stage audio."
        )

    return {
        "tracks": tracks,
        "stage_start": min(piece["start_time"] for piece in covered),
        "stage_end": max(piece["end_time"] for piece in covered),
    }


def build_timeline(values, stage_start, stage_end):
    frame_rate = values["frame_rates"][0] or 30.0
    frame_count = int((stage_end - stage_start) * frame_rate)
    return {
        "target_width": values["target_width"] or values["widths"][0],
        "target_height": values["target_height"] or values["heights"][0],
        "frame_rate": frame_rate,
        "detect_start": stage_start,
        "detect_end": stage_start + frame_count / frame_rate,
    }


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    synchronized = synchronize(values["videos"])
    timeline = build_timeline(
        values, synchronized["stage_start"], synchronized["stage_end"]
    )
    sys.stdout.write(json.dumps({**synchronized, **timeline}))


if __name__ == "__main__":
    main()
