[English](README.md) · [한국어](README.ko.md) · [中文](README.zh.md)

# Crosscut

A model-compose workflow and browser editor that cut several recordings of one performance into a single cross-cut video. Each camera is a link to any site yt-dlp supports, or a video file you upload. Cameras take turns on the beat of the song.

| Situation | Cut |
| --- | --- |
| When the next camera starts a zoom-in, a fast pan or a close-up on a beat | The cut lands on that beat. |
| When there is no such beat | The cut lands on the beat that stands out most from the beats around it. |
| When the next camera shows the same person as the previous one | The shot starts on that face where the previous face was and zooms out. |
| When it doesn't | The shot cuts straight to the full frame. |

## Dependencies

| Dependency | Version |
| :---: | :---: |
| Python | 3.12 or later |
| [uv](https://github.com/astral-sh/uv) | ✗ |
| [model-compose](https://github.com/hanyeol/model-compose) | 0.4.128 |
| Node.js, `npm` | 22.18 or later |
| `ffmpeg`, `ffprobe` | ✗ |
| Google Chrome | ✗ |
| A JS runtime such as `deno` | ✗ |
| NVIDIA GPU driver | CUDA 12 support |

Node.js, `ffmpeg`, `ffprobe` and the JS runtime must be in your `PATH`, and because of `onnxruntime-gpu` the project installs only on x64 Windows and Linux. Google Chrome only opens for links that need you to sign in, and you can pick another browser with `BROWSER_CHANNEL`. The JS runtime is only used when yt-dlp handles YouTube links.

## Quick Start

Clone this repository:

```bash
git clone https://github.com/MindrLabs/crosscut.git
cd crosscut
```

Install the packages:

```bash
uv sync
```

Run it:

```bash
uv run model-compose up
```

The API is at <http://localhost:8080/api> and the hot-reloading editor dev server at <http://localhost:5173>. The first run is slow because it installs the npm packages and downloads the `antelopev2` face models.

## HTTP API

```bash
curl -X POST http://localhost:8080/api/workflows/runs \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"render-crosscut","wait_for_completion":true,"output_only":true,
       "input":{"width":1280,"height":720,"min_bars":2,"max_bars":4,
                "cameras":[{"url":"https://www.youtube.com/watch?v=..."},
                           {"path":"/path/to/camera-b.mp4"}]}}'
```

| Input field | Description | Location | Optional |
| --- | --- | :---: | :---: |
| `url` | Link to a site yt-dlp supports. | `cameras[]` | ✗ without `path` |
| `path` | Path of a video file the server opens directly. | `cameras[]` | ✗ without `url` |
| `width`, `height` | Defaults `1280` and `720`. | `input` | ✓ |
| `min_bars`, `max_bars` | The fewest and most bars of four beats one camera stays on, defaults `2` and `4`. Within that range, when no beat has the next camera starting a zoom-in, pan or close-up, the cut falls on the beat that stands out most from the beats around it. | `input` | ✓ |
| `highlight_sensitivity` | One of `0.15`, `0.3`, `0.5` and `0.7`, default `0.3`. The higher the value, the more of the next camera's zoom-ins, pans and close-ups count as events, and the cut lands on those beats. | `input` | ✓ |
| `transition_duration` | Zoom-out length in seconds, one of `0`, `0.3`, `0.6` and `1`, default `0.6`. With `0` the camera changes on a plain cut. | `input` | ✓ |
| `glow_intensity` | Glow strength, one of `0`, `0.3`, `0.6` and `1`, default `0`. A cut that lands on a zoom-in, pan or close-up event flashes brighter and fades back within 0.15 seconds. With `0` there is no glow. | `input` | ✓ |
| `focus_images` | Paths of face photos of one person. With them each cut looks for that person first and falls back to the largest face. Close-up events look only at that person's face, with no fallback to the largest face. Without them each cut looks for the person with the largest face on the previous camera. | `input` | ✓ |

| Response field | Description |
| --- | --- |
| `path` | Path of the finished video |
| `url` | URL the finished video is served at |

## Environment Configuration

| Variable | Description | Default |
| :---: | --- | :---: |
| `PYTHON` | The Python that reads link details and runs the scripts that sync, analyze and render the cameras. On Windows `python` resolves to the base install even when started with `uv run`, so put `PYTHON=./.venv/Scripts/python.exe` in `.env`. | `python` |
| `RENDER_BATCH_SIZE` | How many segments render at once. Each segment runs its own ffmpeg re-encode, so the CPU is the first limit you hit when you raise it. | `4` |
| `INSIGHTFACE_DEVICE` | The device face detection runs on. Set `cpu` to keep it off the GPU, which also slows down the video analysis that plans the cuts. | `cuda` |
| `INSIGHTFACE_MAX_CONCURRENT_COUNT` | How many face detection requests run at once. Video analysis uses one model, rendering and `focus_images` embedding use another, and the limit applies to each. `0` means no limit. | `1` |
| `BROWSER_CHANNEL` | The browser opened for sign-in. | `chrome` |
| `BROWSER_PERSISTENT_DIR` | Absolute path of a browser profile that keeps you signed in. When empty, the sign-in is lost when the service stops. | ✗ |
| `NPM` | The `npm` that installs and starts the editor dev server. On Windows put `NPM=npm.cmd` in `.env`. | `npm` |
| `PORT` | The port the HTTP API is served on. | `8080` |
| `WEB_PORT` | The port of the hot-reloading editor dev server. | `5173` |

## Notes

- Respect each site's terms of use and only use videos you have the rights to.
- The workflow aligns cameras by their recorded audio, so the first camera that downloads or opens is the sync reference. Its audio supplies the beats and the soundtrack of the finished video.
- The workflow realigns a video with sections cut out one section at a time and leaves a camera out wherever its sound does not match the first camera. When live vocals differ, as they often do between stages on different days, fewer sections match and some cameras may show up less.
- Cameras with different frame rates and resolutions render at the first camera's frame rate and the output size.
- Downloaded and uploaded videos pile up in `uploads/`, render leftovers in `.cache/`, and finished videos and thumbnails in `.output/`, so delete what you no longer need yourself.
- Over HTTP with `output_only` on, a link that needs a signed-in session pauses the task and returns a `202` response with its `task_id`. Sign in, then resume it by sending `{}` to `POST /api/tasks/<task_id>/resume`.
