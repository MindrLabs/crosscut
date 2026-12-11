import json
import sys
import uuid
from pathlib import Path

from run_checked import run_checked
from segments import SEGMENT_DIRECTORY


def quote(path):
    return Path(path).resolve().as_posix().replace("'", "'\\''")


def list_segments(paths):
    Path(SEGMENT_DIRECTORY).mkdir(parents=True, exist_ok=True)
    name = uuid.uuid4().hex
    list_path = f"{SEGMENT_DIRECTORY}/{name}.txt"
    lines = [f"file '{quote(path)}'\n" for path in paths]
    Path(list_path).write_text("".join(lines), encoding="utf-8")
    return {"list": list_path, "path": f"{SEGMENT_DIRECTORY}/{name}.mp4"}


def concatenate(segments):
    run_checked(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            segments["list"],
            "-c",
            "copy",
            segments["path"],
        ]
    )


def main():
    paths = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    segments = list_segments(paths)
    concatenate(segments)
    sys.stdout.write(json.dumps({"path": segments["path"]}))


if __name__ == "__main__":
    main()
