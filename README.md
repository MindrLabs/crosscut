[English](README.md) · [한국어](README.ko.md) · [中文](README.zh.md)

# Crosscut

A model-compose workflow and browser editor that cut several recordings of one performance into a single cross-cut video. Each camera is a link to any site yt-dlp supports, or a video file you upload. Cameras change on the beat of the song, where possible on or right after the peak of a zoom-in, pan or close-up, to the camera whose framing of the face carries on most naturally.

![Crosscut demo](docs/demo.gif)

## Dependencies

| Dependency | Version |
| :---: | :---: |
| Python | 3.12 or later |
| [uv](https://github.com/astral-sh/uv) | ✗ |
| [model-compose](https://github.com/hanyeol/model-compose) | `50e4dfd` on `main` |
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
| `min_bars`, `max_bars` | The fewest and most bars of four beats one camera stays on, defaults `2` and `4`. Within that range, Crosscut avoids cuts that clash in pan direction, go straight back to the camera from two cuts before, or land just after the current camera's own video changes scene or just before the next camera's does. Among the rest, it first picks the beat or half beat on or right after the peak of the current camera's zoom-in, pan or close-up, and otherwise a beat that stands out from the beats around it. Between cut points with equal highlight scores, it prefers the next camera that keeps the size and place of the largest face and the number, size and spread of all the faces on screen. It plans all the cuts of the song at once. | `input` | ✓ |
| `highlight_sensitivity` | One of `0.15`, `0.3`, `0.5` and `0.7`, default `0.3`. The higher the value, the more of the current camera's zoom-ins, pans and close-ups count as events, and the edit holds each one until its peak, then cuts on the beat or half beat that lands on or right after it. A move that starts within a beat after the camera's own video changes scene, or that runs across such a change before its peak, does not count. | `input` | ✓ |
| `transition_duration` | Zoom transition length in seconds, one of `0`, `0.3`, `0.6` and `1`, default `0.6`. When the next camera's face is smaller, the next shot starts at the previous face's size and zooms out. When it is bigger, the current shot zooms in on the face toward its size in the next shot before the cut. Both zooms magnify the frame at most twice and follow the face as it moves. A short shot zooms for at most half its length. With `0` the camera changes on a plain cut. | `input` | ✓ |
| `glow_intensity` | Glow strength, one of `0`, `0.3`, `0.6` and `1`, default `0`. A cut made on or right after the peak of a zoom-in, pan or close-up event flashes brighter and fades back within 0.15 seconds. With `0` there is no glow. | `input` | ✓ |
| `dissolve_duration` | Dissolve length in seconds, one of `0`, `0.1`, `0.2` and `0.33`, default `0`. On every cut, the two cameras blend for half of that time before the cut and half after, and for less on a short shot. With `0` there is no dissolve. | `input` | ✓ |

| Response field | Description |
| --- | --- |
| `path` | Path of the finished video |
| `url` | URL the finished video is served at |

## Environment Configuration

| Variable | Description | Default |
| :---: | --- | :---: |
| `PYTHON` | The Python that reads link details and runs the scripts that sync, analyze and render the cameras. On Windows `python` resolves to the base install even when started with `uv run`, so put `PYTHON=./.venv/Scripts/python.exe` in `.env`. | `python` |
| `CAMERA_BATCH_SIZE` | How many cameras download and get their analysis copy at once. One camera's copy is made while another downloads, so the network and the GPU work together. | `4` |
| `RENDER_BATCH_SIZE` | How many segments render at once. Each segment runs its own ffmpeg re-encode, so the CPU and memory are the first limits you hit when you raise it. | `2` |
| `INSIGHTFACE_DEVICE` | The device face detection runs on. Set `cpu` to keep it off the GPU, which also slows down the video analysis that plans the cuts. | `cuda` |
| `INSIGHTFACE_MAX_CONCURRENT_COUNT` | How many face detection requests run at once. Video analysis and rendering use separate models, and the limit applies to each. `0` means no limit. | `1` |
| `BROWSER_CHANNEL` | The browser opened for sign-in. | `chrome` |
| `BROWSER_PERSISTENT_DIR` | Path of the browser profile that keeps you signed in. Each camera opens its own tab, but they share this one profile, so you sign in to a site once and stay signed in after the service restarts. | `.cache/browser` |
| `NPM` | The `npm` that installs and starts the editor dev server. On Windows put `NPM=npm.cmd` in `.env`. | `npm` |
| `PORT` | The port the HTTP API is served on. | `8080` |
| `WEB_PORT` | The port of the hot-reloading editor dev server. | `5173` |

## Pipeline

```text
prepare-camera for each camera
  ├→ resolve-camera (download the link with yt-dlp or open the file)
  │    ↓
  │  fit (smaller copy for analysis, NVDEC)
  ↓
sync-sources (sync the cameras by their audio)
  ├→ measure-camera-motion (zooms, pans and scene changes, ORB + RANSAC)
  ↓
track-beats (beats of the song, spectral flux)
  ↓
score-chunk-faces for each part of each camera
  ├→ sample-frames (frames on the beats)
  │    ↓
  │  detect-faces (antelopev2)
  │    ↓
  │  score-frames (face size, frontality and sharpness)
  ↓
build-edit-plan (cut points and the next camera)
  ↓
render-segment for each segment
  ├→ sample-face-frames
  │    ↓
  │  detect-faces (antelopev2)
  │    ↓
  │  plan-zoom (zoom, glow and dissolve)
  │    ↓
  │  encode-segment (libx264)
  ↓
concatenate-segments (ffmpeg concat)
  ↓
lay-soundtrack (audio of the first camera)
  ↓
MP4
```

## Notes

- Respect each site's terms of use and only use videos you have the rights to.
- The workflow syncs cameras by their recorded audio, so the first camera that downloads or opens is the sync reference. Its audio supplies the beats and the soundtrack of the finished video.
- The workflow realigns a video with sections cut out one section at a time and leaves a camera out wherever its sound does not match the first camera. When live vocals differ, as they often do between stages on different days, fewer sections match and some cameras may show up less.
- Cameras with different frame rates and resolutions render at the first camera's frame rate and the output size.
- A camera video whose long side exceeds 640 pixels gets a copy with its long side scaled down to 640 pixels in the original's folder before analysis, made once. Analysis reads the copy and rendering reads the original. Making the copy decodes the original on an NVIDIA GPU, and the render does so only when the original is more than twice the output size in both width and height. The CPU decodes rotated videos and any video the GPU fails on. On the CPU an 8K video takes a few minutes to copy.
- Camera motion is measured on one thread per camera at the same time, with OpenCV's own parallel processing turned off. When the two overlapped, analysis sometimes stalled.
- Downloaded and uploaded videos pile up in `uploads/`, render leftovers in `.cache/`, and finished videos and thumbnails in `output/`, so delete what you no longer need yourself.
- Over HTTP with `output_only` on, a link that needs a signed-in session pauses the task and returns a `202` response with its `task_id`. Sign in, then resume it by sending `{}` to `POST /api/tasks/<task_id>/resume`.
