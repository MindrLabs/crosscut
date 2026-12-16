import json
import shutil
import subprocess
import sys
import uuid
from pathlib import Path

from hardware_decode import (
    CUDA_DECODING,
    cuda_scale,
    decodes_on_gpu,
    video_stream,
)
from sample_frames import FRAME_DIRECTORY

HARDWARE_TIMEOUT_SECONDS = 60


def frame_command(target, decoding, video_filter, path):
    return [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        *decoding,
        "-ss",
        str(target["start_time"]),
        "-i",
        str(target["video"]),
        "-frames:v",
        "1",
        "-vf",
        video_filter,
        "-an",
        "-pix_fmt",
        "rgb24",
        "-c:v",
        "ppm",
        str(path),
    ]


def wrote_frame(command, path, timeout=None):
    try:
        result = subprocess.run(
            command,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return False

    return result.returncode == 0 and path.exists()


def sample_frame(target, width, height, path):
    crop = f"crop={width}:{height}"
    software = frame_command(
        target,
        [],
        f"scale={width}:{height}:force_original_aspect_ratio=increase,{crop}",
        path,
    )

    try:
        stream = video_stream(target["video"])
    except SystemExit:
        return None

    if decodes_on_gpu(stream, width, height):
        hardware = frame_command(
            target,
            CUDA_DECODING,
            f"{cuda_scale(width, height, cover=True)},{crop}",
            path,
        )

        if wrote_frame(hardware, path, HARDWARE_TIMEOUT_SECONDS):
            return path.as_posix()

    return path.as_posix() if wrote_frame(software, path) else None


def sample_face_frames(targets, width, height):
    directory = Path(FRAME_DIRECTORY, uuid.uuid4().hex)
    directory.mkdir(parents=True)
    frames = [
        target["video"]
        and sample_frame(target, width, height, directory / f"{index:02d}.ppm")
        for index, target in enumerate(targets)
    ]

    if not any(frames):
        shutil.rmtree(directory, ignore_errors=True)

    return {"frames": frames}


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    sampled = sample_face_frames(
        values["targets"], values["width"], values["height"]
    )
    sys.stdout.write(json.dumps(sampled))


if __name__ == "__main__":
    main()
