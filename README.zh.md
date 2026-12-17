[English](README.md) · [한국어](README.ko.md) · [中文](README.zh.md)

# Crosscut

把同一场演出的多段录像剪成一段交叉剪辑视频的 model-compose 工作流和浏览器编辑器。每个机位可以是 yt-dlp 支持的任意网站的链接，也可以是你上传的视频文件。机位在歌曲的节拍上切换，并尽量在推近、摇镜或特写的峰值处或紧随其后，切到人脸衔接最自然的机位。

![Crosscut 演示](docs/demo.gif)

## 依赖

| 依赖 | 版本 |
| :---: | :---: |
| Python | 3.12 或更高 |
| [uv](https://github.com/astral-sh/uv) | ✗ |
| [model-compose](https://github.com/hanyeol/model-compose) | `main` 上的 `50e4dfd` |
| Node.js、`npm` | 22.18 或更高 |
| `ffmpeg`、`ffprobe` | ✗ |
| Google Chrome | ✗ |
| `deno` 之类的 JS 运行时 | ✗ |
| NVIDIA GPU 驱动 | 支持 CUDA 12 |

Node.js、`ffmpeg`、`ffprobe` 和 JS 运行时必须在 `PATH` 中，而且因为 `onnxruntime-gpu`，本项目只能在 x64 的 Windows 和 Linux 上安装。Google Chrome 只在遇到需要登录的链接时打开，可以用 `BROWSER_CHANNEL` 换成其他浏览器。JS 运行时只在 yt-dlp 处理 YouTube 链接时使用。

## 快速开始

克隆此仓库：

```bash
git clone https://github.com/MindrLabs/crosscut.git
cd crosscut
```

安装依赖包：

```bash
uv sync
```

运行：

```bash
uv run model-compose up
```

API 地址是 <http://localhost:8080/api>，支持热重载的编辑器开发服务器地址是 <http://localhost:5173>。首次运行要安装 npm 包并下载 `antelopev2` 人脸模型，所以比较慢。

## HTTP API

```bash
curl -X POST http://localhost:8080/api/workflows/runs \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"render-crosscut","wait_for_completion":true,"output_only":true,
       "input":{"width":1280,"height":720,"min_bars":2,"max_bars":4,
                "cameras":[{"url":"https://www.youtube.com/watch?v=..."},
                           {"path":"/path/to/camera-b.mp4"}]}}'
```

| 输入字段 | 说明 | 位置 | 可选 |
| --- | --- | :---: | :---: |
| `url` | yt-dlp 支持的网站的链接。 | `cameras[]` | 没有 `path` 时 ✗ |
| `path` | 服务器直接打开的视频文件路径。 | `cameras[]` | 没有 `url` 时 ✗ |
| `width`、`height` | 默认值为 `1280`、`720`。 | `input` | ✓ |
| `min_bars`、`max_bars` | 一个机位持续的最少和最多小节数（每小节四拍），默认值为 `2`、`4`。在这个范围内，先避开摇镜方向相冲突的切换、直接切回两次之前那个机位的切换，以及当前机位视频刚换场之后或下一个机位视频即将换场之前的切换。其余切点中，优先选与当前机位的推近、摇镜或特写峰值重合或紧随其后的一拍或半拍，没有时再选比前后节拍更突出的节拍。高光分数相同的切点之间，选更能接上最大那张脸的大小和位置，以及画面中所有人脸的数量、大小和分布的下一个机位。整首歌的切点一次规划完成。 | `input` | ✓ |
| `highlight_sensitivity` | `0.15`、`0.3`、`0.5`、`0.7` 之一，默认值为 `0.3`。值越大，当前机位的推近、摇镜和特写越多被当作事件，剪辑会把动作播到峰值，再在与峰值重合或紧随其后的一拍或半拍切换。在机位视频本身换场后一拍内开始、或在峰值前跨过换场的动作不算事件。 | `input` | ✓ |
| `transition_duration` | 推拉转场的时长（秒），`0`、`0.3`、`0.6`、`1` 之一，默认值为 `0.6`。下一个机位的人脸更小时，下一个镜头从上一张脸的大小开始拉远；更大时，当前镜头在切换前把人脸推近到下一个镜头里的大小。两种推拉最多都放大到两倍，并会跟随人脸移动。较短的镜头最多用一半时长推拉。为 `0` 时直接硬切。 | `input` | ✓ |
| `glow_intensity` | 发光强度，`0`、`0.3`、`0.6`、`1` 之一，默认值为 `0`。在推近、摇镜或特写事件峰值处或紧随其后切过去的镜头会短暂变亮，并在 0.15 秒内恢复。为 `0` 时不发光。 | `input` | ✓ |
| `dissolve_duration` | 叠化时长（秒），`0`、`0.1`、`0.2`、`0.33` 之一，默认值为 `0`。每个切点前后各用一半时长让两个机位交叠过渡，镜头较短时交叠也相应变短。为 `0` 时不叠化。 | `input` | ✓ |

| 响应字段 | 说明 |
| --- | --- |
| `path` | 成片的路径 |
| `url` | 提供成片的 URL |

## 环境配置

| 变量 | 说明 | 默认值 |
| :---: | --- | :---: |
| `PYTHON` | 读取链接信息并运行对齐、分析和渲染机位的脚本的 Python。在 Windows 上即使通过 `uv run` 运行，`python` 也会指向系统安装的版本，所以要在 `.env` 里写上 `PYTHON=./.venv/Scripts/python.exe`。 | `python` |
| `CAMERA_BATCH_SIZE` | 同时下载并生成分析副本的机位数。一个机位在下载时，另一个机位的副本同时在生成，网络和 GPU 一起工作。 | `4` |
| `RENDER_BATCH_SIZE` | 同时渲染的片段数。每个片段各自跑一次 ffmpeg 重新编码，所以调高后最先到达上限的是 CPU 和内存。 | `2` |
| `INSIGHTFACE_DEVICE` | 运行人脸检测的设备。设为 `cpu` 就不使用 GPU，但为规划切换而做的视频分析也会变慢。 | `cuda` |
| `INSIGHTFACE_MAX_CONCURRENT_COUNT` | 同时运行的人脸检测请求数。视频分析和渲染各用一个模型，这个上限对每个模型分别生效。为 `0` 时不设上限。 | `1` |
| `BROWSER_CHANNEL` | 登录时打开的浏览器。 | `chrome` |
| `BROWSER_PERSISTENT_DIR` | 保留登录状态的浏览器配置文件路径。每个机位各开一个标签页，但共用这一个配置文件，所以同一网站只需登录一次，服务重启后登录状态也还在。 | `.cache/browser` |
| `NPM` | 用来安装并启动编辑器开发服务器的 `npm`。在 Windows 上要在 `.env` 里写上 `NPM=npm.cmd`。 | `npm` |
| `PORT` | HTTP API 的端口。 | `8080` |
| `WEB_PORT` | 支持热重载的编辑器开发服务器端口。 | `5173` |

## 流程

```text
每个机位跑 prepare-camera
  ├→ resolve-camera（用 yt-dlp 下载链接或打开文件）
  │    ↓
  │  fit（用于分析的缩小副本，NVDEC）
  ↓
sync-sources（按音频同步机位）
  ├→ measure-camera-motion（推拉、摇镜和换场，ORB + RANSAC）
  ↓
track-beats（歌曲的节拍，频谱通量）
  ↓
每个机位的每一段跑 score-chunk-faces
  ├→ sample-frames（落在节拍上的帧）
  │    ↓
  │  detect-faces（antelopev2）
  │    ↓
  │  score-frames（脸的大小、正面程度、清晰度）
  ↓
build-edit-plan（切点和下一个机位）
  ↓
每个片段跑 render-segment
  ├→ sample-face-frames
  │    ↓
  │  detect-faces（antelopev2）
  │    ↓
  │  plan-zoom（推拉、发光、叠化）
  │    ↓
  │  encode-segment（libx264）
  ↓
concatenate-segments（ffmpeg concat）
  ↓
lay-soundtrack（第一个机位的音频）
  ↓
MP4
```

## 注意事项

- 请遵守各网站的使用条款，只使用你有权使用的视频。
- 工作流靠录像里的音频对齐机位，所以第一个下载或打开成功的机位是同步基准。节拍和成片的音轨都来自这个机位的音频。
- 中间被剪掉部分的视频会按段重新对齐，声音和第一个机位对不上的段不会用到那个机位。如果现场人声不同（比如不同日期的舞台），能对上的段会变少，有些机位出现得会少一些。
- 机位之间帧率和分辨率不同也没关系，会按第一个机位的帧率和输出尺寸渲染。
- 长边超过 640 像素的机位视频会在分析前于原视频所在的文件夹生成一份长边缩到 640 像素的副本，只生成一次。分析使用这份副本，渲染使用原视频。生成副本时用 NVIDIA GPU 解码原视频，渲染只在原视频的宽和高都超过输出尺寸两倍时才用 GPU 解码。带旋转信息的视频和 GPU 解码失败的视频改用 CPU 解码。用 CPU 时 8K 视频生成副本需要几分钟。
- 机位运动按每个机位一个线程同时测量，并关闭 OpenCV 自身的并行处理。两种并行重叠时，分析曾经卡住。
- 下载和上传的视频会堆在 `uploads/`，渲染中间文件在 `.cache/`，成片和缩略图在 `output/`，不需要的文件请自行删除。
- 通过 HTTP 并开启 `output_only` 运行时，如果遇到需要登录会话的链接，任务会暂停并返回带有 `task_id` 的 `202` 响应。登录后向 `POST /api/tasks/<task_id>/resume` 发送 `{}` 即可继续。
