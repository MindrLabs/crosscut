import json
import os
import sys
from pathlib import Path

from hardware_decode import (
    CUDA_DECODING,
    cuda_scale,
    rotation,
    run_with_fallback,
    video_stream,
)
from run_checked import run_checked

MAX_DIMENSION = 640
KEYFRAME_SECONDS = 1
HARDWARE_TIMEOUT_SECONDS = 900
HARDWARE_TIMEOUT_RATIO = 0.5


def even(value):
    return max(2, round(value / 2) * 2)


def fitted_size(width, height, limit=MAX_DIMENSION):
    longest = max(width, height)

    if longest <= limit:
        return None

    scale = limit / longest
    return even(width * scale), even(height * scale)


def displayed_size(stream):
    if abs(rotation(stream)) % 180 == 90:
        return stream["height"], stream["width"]

    return stream["width"], stream["height"]


def video_size(path):
    return displayed_size(video_stream(path))


def hardware_timeout(stream):
    try:
        duration = float(stream.get("duration", 0))
    except ValueError:
        duration = 0

    return max(HARDWARE_TIMEOUT_SECONDS, duration * HARDWARE_TIMEOUT_RATIO)


def fitted_path(path, limit):
    source = Path(path)
    return source.with_name(f"{source.stem}.fit{limit}.mp4").as_posix()


def transcode_command(path, partial, decoding, video_filter):
    return [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        *decoding,
        "-i",
        str(path),
        "-map",
        "0:v:0",
        "-map",
        "0:a?",
        "-vf",
        video_filter,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-force_key_frames",
        f"expr:gte(t,n_forced*{KEYFRAME_SECONDS})",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        "-movflags",
        "+faststart",
        str(partial),
    ]


def transcode(path, target, size, stream):
    partial = Path(target).with_suffix(".partial.mp4")
    width, height = size
    software = transcode_command(path, partial, [], f"scale={width}:{height}")

    if rotation(stream) != 0:
        run_checked(software)
    else:
        run_with_fallback(
            software,
            transcode_command(
                path, partial, CUDA_DECODING, cuda_scale(width, height)
            ),
            hardware_timeout(stream),
        )

    os.replace(partial, target)


def fit_video(path, limit=MAX_DIMENSION):
    stream = video_stream(path)
    size = fitted_size(*displayed_size(stream), limit)

    if size is None:
        return path

    target = fitted_path(path, limit)

    if not Path(target).exists():
        transcode(path, target, size, stream)

    return target


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    sys.stdout.write(json.dumps({"path": fit_video(values["path"])}))


if __name__ == "__main__":
    main()
