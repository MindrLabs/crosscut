import subprocess

import numpy as np


def load_samples(path, sample_rate, start_time=None, end_time=None):
    command = ["ffmpeg", "-v", "error"]

    if start_time is not None:
        command += ["-ss", str(start_time)]

    if end_time is not None:
        command += ["-t", str(end_time - (start_time or 0.0))]

    command += [
        "-i",
        path,
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(sample_rate),
        "-f",
        "s16le",
        "-",
    ]
    raw = subprocess.run(command, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32)
