import json
import subprocess

from run_checked import run_checked

CUDA_DECODING = ["-hwaccel", "cuda", "-hwaccel_output_format", "cuda"]


def video_stream(path):
    output = run_checked(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height,duration:stream_side_data=rotation",
            "-of",
            "json",
            str(path),
        ]
    )
    return json.loads(output)["streams"][0]


def rotation(stream):
    return next(
        (
            side_data["rotation"]
            for side_data in stream.get("side_data_list", [])
            if "rotation" in side_data
        ),
        0,
    )


def decodes_on_gpu(stream, width, height):
    return (
        rotation(stream) == 0
        and stream["width"] > width
        and stream["height"] > height
    )


def cuda_scale(width, height, cover=False):
    aspect = ":force_original_aspect_ratio=increase" if cover else ""
    return (
        f"scale_cuda={width}:{height}{aspect}"
        ":format=nv12,hwdownload,format=nv12"
    )


def run_with_fallback(software_command, hardware_command, timeout):
    try:
        result = subprocess.run(
            hardware_command,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return run_checked(software_command)

    if result.returncode == 0:
        return result.stdout

    return run_checked(software_command)
