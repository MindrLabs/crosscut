import json
import os
import sys
from pathlib import Path

from run_checked import run_checked

MAX_DIMENSION = 1920


def even(value):
    return max(2, round(value / 2) * 2)


def fitted_size(width, height, limit=MAX_DIMENSION):
    longest = max(width, height)

    if longest <= limit:
        return None

    scale = limit / longest
    return even(width * scale), even(height * scale)


def video_size(path):
    output = run_checked(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height:stream_side_data=rotation",
            "-of",
            "json",
            str(path),
        ]
    )
    stream = json.loads(output)["streams"][0]
    rotation = next(
        (
            side_data["rotation"]
            for side_data in stream.get("side_data_list", [])
            if "rotation" in side_data
        ),
        0,
    )

    if abs(rotation) % 180 == 90:
        return stream["height"], stream["width"]

    return stream["width"], stream["height"]


def fitted_path(path, limit):
    source = Path(path)
    return source.with_name(f"{source.stem}.fit{limit}.mp4").as_posix()


def transcode(path, target, size):
    partial = Path(target).with_suffix(".partial.mp4")
    run_checked(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-i",
            str(path),
            "-map",
            "0:v:0",
            "-map",
            "0:a?",
            "-vf",
            f"scale={size[0]}:{size[1]}",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "copy",
            "-movflags",
            "+faststart",
            str(partial),
        ]
    )
    os.replace(partial, target)


def fit_video(path, limit=MAX_DIMENSION):
    size = fitted_size(*video_size(path), limit)

    if size is None:
        return path

    target = fitted_path(path, limit)

    if not Path(target).exists():
        transcode(path, target, size)

    return target


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    sys.stdout.write(json.dumps({"path": fit_video(values["path"])}))


if __name__ == "__main__":
    main()
