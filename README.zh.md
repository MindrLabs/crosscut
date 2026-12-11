[English](README.md) · [한국어](README.ko.md) · [中文](README.zh.md)

# Crosscut

把同一场演出的多段录像剪成一段交叉剪辑视频的 model-compose 工作流和浏览器编辑器。每个机位可以是 yt-dlp 支持的任意网站的链接，也可以是你上传的视频文件。机位在歌曲的节拍上轮流切换。

| 情况 | 切换 |
| --- | --- |
| 有下一个机位开始推近、快速摇镜或特写的节拍时 | 切在那一拍。 |
| 没有这样的节拍时 | 切在和前后节拍相比最突出的节拍。 |
| 下一个机位里找到和上一个机位相同的人时 | 镜头从上一张脸的位置接到这个人的脸上再拉远。 |
| 找不到相同的人时 | 直接切到完整画面。 |

## 依赖

| 依赖 | 版本 |
| :---: | :---: |
| Python | 3.12 或更高 |
| [uv](https://github.com/astral-sh/uv) | ✗ |
| [model-compose](https://github.com/hanyeol/model-compose) | 0.4.128 |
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
| `min_bars`、`max_bars` | 一个机位持续的最少和最多小节数（每小节四拍），默认值为 `2`、`4`。在这个范围内，如果没有哪一拍是下一个机位开始推近、摇镜或特写，就选和前后节拍相比最突出的节拍切换。 | `input` | ✓ |
| `highlight_sensitivity` | `0.15`、`0.3`、`0.5`、`0.7` 之一，默认值为 `0.3`。值越大，下一个机位的推近、摇镜和特写的开始越多被当作事件，切点就落在那些节拍上。 | `input` | ✓ |
| `transition_duration` | 拉远镜头的时长（秒），`0`、`0.3`、`0.6`、`1` 之一，默认值为 `0.6`。为 `0` 时直接硬切。 | `input` | ✓ |
| `glow_intensity` | 发光强度，`0`、`0.3`、`0.6`、`1` 之一，默认值为 `0`。落在推近、摇镜或特写事件上的切点会短暂变亮，并在 0.15 秒内恢复。为 `0` 时不发光。 | `input` | ✓ |
| `focus_images` | 同一个人的人脸照片路径列表。提供时每次切换都先找这个人，找不到就用最大的人脸。判断特写事件时只看这个人的脸，不会改用最大的人脸。不提供时每次切换都找上一个机位里脸最大的那个人。 | `input` | ✓ |

| 响应字段 | 说明 |
| --- | --- |
| `path` | 成片的路径 |
| `url` | 提供成片的 URL |

## 环境配置

| 变量 | 说明 | 默认值 |
| :---: | --- | :---: |
| `PYTHON` | 读取链接信息并运行对齐、分析和渲染机位的脚本的 Python。在 Windows 上即使通过 `uv run` 运行，`python` 也会指向系统安装的版本，所以要在 `.env` 里写上 `PYTHON=./.venv/Scripts/python.exe`。 | `python` |
| `RENDER_BATCH_SIZE` | 同时渲染的片段数。每个片段各自跑一次 ffmpeg 重新编码，所以调高后最先到达上限的是 CPU。 | `4` |
| `INSIGHTFACE_DEVICE` | 运行人脸检测的设备。设为 `cpu` 就不使用 GPU，但为规划切换而做的视频分析也会变慢。 | `cuda` |
| `INSIGHTFACE_MAX_CONCURRENT_COUNT` | 同时运行的人脸检测请求数。视频分析用一个模型，渲染和 `focus_images` 嵌入用另一个模型，这个上限对每个模型分别生效。为 `0` 时不设上限。 | `1` |
| `BROWSER_CHANNEL` | 登录时打开的浏览器。 | `chrome` |
| `BROWSER_PERSISTENT_DIR` | 保留登录状态的浏览器配置文件的绝对路径。留空时，服务停止后登录状态也会丢失。 | ✗ |
| `NPM` | 用来安装并启动编辑器开发服务器的 `npm`。在 Windows 上要在 `.env` 里写上 `NPM=npm.cmd`。 | `npm` |
| `PORT` | HTTP API 的端口。 | `8080` |
| `WEB_PORT` | 支持热重载的编辑器开发服务器端口。 | `5173` |

## 注意事项

- 请遵守各网站的使用条款，只使用你有权使用的视频。
- 工作流靠录像里的音频对齐机位，所以第一个下载或打开成功的机位是同步基准。节拍和成片的音轨都来自这个机位的音频。
- 中间被剪掉部分的视频会按段重新对齐，声音和第一个机位对不上的段不会用到那个机位。如果现场人声不同（比如不同日期的舞台），能对上的段会变少，有些机位出现得会少一些。
- 机位之间帧率和分辨率不同也没关系，会按第一个机位的帧率和输出尺寸渲染。
- 下载和上传的视频会堆在 `uploads/`，渲染中间文件在 `.cache/`，成片和缩略图在 `.output/`，不需要的文件请自行删除。
- 通过 HTTP 并开启 `output_only` 运行时，如果遇到需要登录会话的链接，任务会暂停并返回带有 `task_id` 的 `202` 响应。登录后向 `POST /api/tasks/<task_id>/resume` 发送 `{}` 即可继续。
