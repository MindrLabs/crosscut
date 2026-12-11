import json
import subprocess
import sys
import uuid
from pathlib import Path

from sampling import ANALYSIS_FRAME_RATE

FRAME_SIZE = 640
FRAME_DIRECTORY = ".cache/frames"


def sample_frames(path, start_time, end_time):
    directory = Path(FRAME_DIRECTORY, uuid.uuid4().hex)
    directory.mkdir(parents=True)
    filters = ",".join(
        [
            f"fps={ANALYSIS_FRAME_RATE}",
            f"scale={FRAME_SIZE}:{FRAME_SIZE}"
            ":force_original_aspect_ratio=decrease",
        ]
    )
    command = [
        "ffmpeg",
        "-v",
        "error",
        "-ss",
        str(start_time),
        "-t",
        str(end_time - start_time),
        "-i",
        path,
        "-an",
        "-vf",
        filters,
        "-pix_fmt",
        "rgb24",
        "-c:v",
        "ppm",
        "-f",
        "image2",
        str(directory / "%05d.ppm"),
    ]
    subprocess.run(command, capture_output=True, check=True)
    frames = sorted(directory.glob("*.ppm"))

    if not frames:
        directory.rmdir()

    return [frame.as_posix() for frame in frames]


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    frames = sample_frames(
        values["video"], values["start_time"], values["end_time"]
    )
    sys.stdout.write(json.dumps(frames))


if __name__ == "__main__":
    main()
