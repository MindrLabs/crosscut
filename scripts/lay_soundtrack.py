import json
import os
import sys
from pathlib import Path

from run_checked import run_checked

OUTPUT_DIRECTORY = "output"


def lay_soundtrack(video, soundtrack, target):
    partial = Path(target).with_suffix(".partial.mp4")
    partial.parent.mkdir(parents=True, exist_ok=True)
    run_checked(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-i",
            video,
            "-ss",
            str(soundtrack["start_time"]),
            "-t",
            str(soundtrack["end_time"] - soundtrack["start_time"]),
            "-i",
            soundtrack["source_video"],
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-af",
            "apad",
            "-shortest",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            str(partial),
        ]
    )
    os.replace(partial, target)


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    name = f"{values['name']}.mp4"
    lay_soundtrack(
        values["video"],
        values["soundtrack"],
        f"{OUTPUT_DIRECTORY}/{name}",
    )
    sys.stdout.write(json.dumps({"path": name}))


if __name__ == "__main__":
    main()
