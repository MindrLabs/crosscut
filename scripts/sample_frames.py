import json
import re
import shutil
import subprocess
import sys
import uuid
from pathlib import Path

FRAME_SIZE = 640
FRAME_DIRECTORY = ".cache/frames"
TAIL_SECONDS = 1.0
FRAME_TIME_PATTERN = re.compile(r"\bpts_time:(-?[0-9.]+)")


def frame_selection(start_time, beat_times):
    crossings = "+".join(
        f"gte(t,{offset})*not(gte(prev_t,{offset}))"
        for offset in (time - start_time for time in beat_times)
    )
    return f"select='{crossings}'"


def sample_frames(path, start_time, end_time, beat_times):
    directory = Path(FRAME_DIRECTORY, uuid.uuid4().hex)
    directory.mkdir(parents=True)
    filters = ",".join(
        [
            frame_selection(start_time, beat_times),
            "showinfo",
            f"scale={FRAME_SIZE}:{FRAME_SIZE}"
            ":force_original_aspect_ratio=decrease",
        ]
    )
    command = [
        "ffmpeg",
        "-v",
        "info",
        "-hide_banner",
        "-nostats",
        "-ss",
        str(start_time),
        "-t",
        str(end_time - start_time + TAIL_SECONDS),
        "-i",
        path,
        "-an",
        "-vf",
        filters,
        "-fps_mode",
        "passthrough",
        "-pix_fmt",
        "rgb24",
        "-c:v",
        "ppm",
        "-f",
        "image2",
        str(directory / "%05d.ppm"),
    ]
    result = subprocess.run(command, capture_output=True, check=True)
    frames = sorted(directory.glob("*.ppm"))
    log = result.stderr.decode("utf-8", errors="replace")
    frame_times = [
        start_time + float(time) for time in FRAME_TIME_PATTERN.findall(log)
    ]

    if len(frame_times) != len(frames):
        shutil.rmtree(directory)
        raise SystemExit(
            f"ffmpeg wrote {len(frames)} frames "
            f"but reported {len(frame_times)} frame times"
        )

    if not frames:
        directory.rmdir()

    return {
        "frames": [frame.as_posix() for frame in frames],
        "frame_times": frame_times,
    }


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    sampled = sample_frames(
        values["video"],
        values["start_time"],
        values["end_time"],
        values["beat_times"],
    )
    sys.stdout.write(json.dumps(sampled))


if __name__ == "__main__":
    main()
