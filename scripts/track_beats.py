import json
import sys

import numpy as np
from audio import load_samples

SAMPLE_RATE = 22050
HOP = 512
FRAME_SIZE = 2048
SNAP_WINDOW = 0.07


def onset_envelope(samples):
    count = 1 + (len(samples) - FRAME_SIZE) // HOP
    stride = samples.strides[0]
    frames = np.lib.stride_tricks.as_strided(
        samples, (count, FRAME_SIZE), (stride * HOP, stride)
    )
    windowed = frames * np.hanning(FRAME_SIZE)
    spectrum = np.log1p(100 * np.abs(np.fft.rfft(windowed, axis=1)))
    rises = np.maximum(np.diff(spectrum, axis=0), 0).sum(axis=1)
    flux = np.concatenate([[0.0], rises])
    return (flux - flux.mean()) / (flux.std() + 1e-9)


def estimate_period(envelope, rate):
    lags = np.arange(int(rate * 60 / 180), int(rate * 60 / 70))
    scores = np.array(
        [np.dot(envelope[:-lag], envelope[lag:]) for lag in lags]
    )
    best = int(np.argmax(scores))

    if 0 < best < len(scores) - 1:
        left, middle, right = scores[best - 1], scores[best], scores[best + 1]
        shift = 0.5 * (left - right) / (left - 2 * middle + right)
        return lags[best] + shift

    return float(lags[best])


def track_beats(path, start_time, end_time):
    samples = load_samples(path, SAMPLE_RATE, start_time, end_time)
    envelope = onset_envelope(samples / 32768.0)
    rate = SAMPLE_RATE / HOP
    period = estimate_period(envelope, rate)
    step = int(round(period))
    sums = [envelope[offset::step].sum() for offset in range(step)]
    phase = int(np.argmax(sums))
    window = int(SNAP_WINDOW * rate)
    beats = []
    position = float(phase)

    while position < len(envelope):
        center = int(round(position))
        low = max(center - window, 0)
        high = min(center + window, len(envelope) - 1)
        peak = low + int(np.argmax(envelope[low : high + 1]))
        index = peak if envelope[peak] > 0.5 else center
        strength = float(envelope[min(index, len(envelope) - 1)])
        beats.append(
            {
                "time": start_time + index / rate,
                "strength": strength,
            }
        )
        position = index + period

    return {"beats": beats, "beat_duration": float(period / rate)}


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    beats = track_beats(
        values["video"], values["start_time"], values["end_time"]
    )
    sys.stdout.write(json.dumps(beats))


if __name__ == "__main__":
    main()
