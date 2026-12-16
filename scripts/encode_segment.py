import json
import sys

from hardware_decode import (
    CUDA_DECODING,
    cuda_scale,
    decodes_on_gpu,
    run_with_fallback,
    video_stream,
)
from run_checked import run_checked

PRESCALE_FACTOR = 2
HARDWARE_TIMEOUT_SECONDS = 300


def overlay_inputs(overlays):
    return [
        argument
        for overlay in overlays
        for argument in (
            "-ss",
            str(overlay["start_time"]),
            "-i",
            str(overlay["video"]),
        )
    ]


def filter_arguments(video_filter, overlays):
    if not overlays:
        return ["-vf", video_filter]

    graph = [f"[0:v]{video_filter}[layer0]"]

    for index, overlay in enumerate(overlays, start=1):
        graph.append(f"[{index}:v]{overlay['filter']}[overlay{index}]")
        graph.append(
            f"[layer{index - 1}][overlay{index}]"
            f"overlay=eof_action=pass:repeatlast=0[layer{index}]"
        )

    return [
        "-filter_complex",
        ";".join(graph),
        "-map",
        f"[layer{len(overlays)}]",
    ]


def encode_command(values, decoding, video_filter):
    overlays = values["overlays"]
    return [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        *decoding,
        "-ss",
        str(values["start_time"]),
        "-i",
        str(values["video"]),
        *overlay_inputs(overlays),
        "-frames:v",
        str(values["frame_count"]),
        *filter_arguments(video_filter, overlays),
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        str(values["path"]),
    ]


def encode_segment(values):
    video_filter = values["filter"]
    software = encode_command(values, [], video_filter)

    stream = video_stream(values["video"])
    prescale_width = values["target_width"] * PRESCALE_FACTOR
    prescale_height = values["target_height"] * PRESCALE_FACTOR

    if not decodes_on_gpu(stream, prescale_width, prescale_height):
        run_checked(software)
        return

    prescale = cuda_scale(prescale_width, prescale_height, cover=True)
    run_with_fallback(
        software,
        encode_command(values, CUDA_DECODING, f"{prescale},{video_filter}"),
        HARDWARE_TIMEOUT_SECONDS,
    )


def main():
    values = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    encode_segment(values)
    sys.stdout.write(json.dumps({"path": values["path"]}))


if __name__ == "__main__":
    main()
