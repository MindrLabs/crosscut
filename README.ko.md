[English](README.md) · [한국어](README.ko.md) · [中文](README.zh.md)

# Crosscut

같은 공연을 찍은 영상 여러 개를 하나의 교차편집 영상으로 만드는 model-compose 워크플로와 브라우저 에디터입니다. 카메라마다 yt-dlp가 지원하는 사이트의 링크를 넣거나 영상 파일을 올리면 됩니다. 카메라는 노래의 박에서 차례로 바뀝니다.

| 상황 | 컷 |
| --- | --- |
| 다음 카메라가 줌인, 빠른 팬, 클로즈업을 시작하는 박이 있을 때 | 그 박에서 자릅니다. |
| 그런 박이 없을 때 | 앞뒤 박들에 비해 가장 두드러지게 센 박에서 자릅니다. |
| 다음 카메라에서 앞 카메라와 같은 사람의 얼굴을 찾았을 때 | 앞 얼굴 자리에서 그 얼굴로 이어지며 줌아웃합니다. |
| 같은 사람의 얼굴을 찾지 못했을 때 | 전체 화면으로 바로 넘어갑니다. |

## 의존성

| 의존성 | 버전 |
| :---: | :---: |
| Python | 3.12 이상 |
| [uv](https://github.com/astral-sh/uv) | ✗ |
| [model-compose](https://github.com/hanyeol/model-compose) | 0.4.128 |
| Node.js, `npm` | 22.18 이상 |
| `ffmpeg`, `ffprobe` | ✗ |
| Google Chrome | ✗ |
| `deno` 같은 JS 런타임 | ✗ |
| NVIDIA GPU 드라이버 | CUDA 12 지원 |

Node.js, `ffmpeg`, `ffprobe`, JS 런타임은 `PATH`에 있어야 하고 `onnxruntime-gpu` 때문에 Windows와 Linux의 x64에서만 설치됩니다. Google Chrome은 로그인이 필요한 링크에서만 뜨고 `BROWSER_CHANNEL`로 바꿀 수 있습니다. JS 런타임은 yt-dlp가 YouTube 링크를 처리할 때만 씁니다.

## 빠른 시작

이 리포지터리 클론:

```bash
git clone https://github.com/MindrLabs/crosscut.git
cd crosscut
```

패키지 설치:

```bash
uv sync
```

실행:

```bash
uv run model-compose up
```

API 주소는 <http://localhost:8080/api>, 핫 리로드되는 에디터 개발 서버 주소는 <http://localhost:5173>입니다. 첫 실행은 npm 패키지를 설치하고 `antelopev2` 얼굴 모델을 내려받아서 느립니다.

## HTTP API

```bash
curl -X POST http://localhost:8080/api/workflows/runs \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"render-crosscut","wait_for_completion":true,"output_only":true,
       "input":{"width":1280,"height":720,"min_bars":2,"max_bars":4,
                "cameras":[{"url":"https://www.youtube.com/watch?v=..."},
                           {"path":"/path/to/camera-b.mp4"}]}}'
```

| 입력 필드 | 설명 | 위치 | 선택 |
| --- | --- | :---: | :---: |
| `url` | yt-dlp가 지원하는 사이트의 링크입니다. | `cameras[]` | `path`가 없으면 ✗ |
| `path` | 서버가 직접 여는 영상 파일 경로입니다. | `cameras[]` | `url`이 없으면 ✗ |
| `width`, `height` | 기본값은 `1280`, `720`입니다. | `input` | ✓ |
| `min_bars`, `max_bars` | 한 카메라가 이어지는 최소·최대 마디 수(4박 기준)이고 기본값은 `2`, `4`입니다. 그 범위 안에서 다음 카메라가 줌인·팬·클로즈업을 시작하는 박이 없으면 앞뒤 박들에 비해 가장 두드러지게 센 박을 골라 자릅니다. | `input` | ✓ |
| `highlight_sensitivity` | `0.15`·`0.3`·`0.5`·`0.7` 중 하나이고 기본값은 `0.3`입니다. 값이 클수록 다음 카메라의 줌인·팬·클로즈업 시작이 더 많이 이벤트로 잡혀 컷이 그 박에 놓입니다. | `input` | ✓ |
| `transition_duration` | `0`·`0.3`·`0.6`·`1` 중 하나인 줌아웃 길이(초)이고 기본값은 `0.6`입니다. `0`이면 그냥 컷으로 넘어갑니다. | `input` | ✓ |
| `glow_intensity` | `0`·`0.3`·`0.6`·`1` 중 하나인 발광 세기이고 기본값은 `0`입니다. 줌인·팬·클로즈업 이벤트에 놓인 컷이 짧게 밝아졌다 0.15초 안에 돌아오고 `0`이면 발광이 없습니다. | `input` | ✓ |
| `focus_images` | 한 사람의 얼굴 사진 경로 목록입니다. 주면 컷마다 그 사람의 얼굴을 먼저 찾아 잇고 찾지 못하면 가장 큰 얼굴로 대신합니다. 클로즈업 이벤트를 잡을 때는 그 사람의 얼굴만 보고 가장 큰 얼굴로 대신하지 않습니다. 비우면 컷마다 앞 카메라에서 가장 큰 얼굴과 같은 사람을 찾아 잇습니다. | `input` | ✓ |

| 응답 필드 | 설명 |
| --- | --- |
| `path` | 완성된 영상의 경로 |
| `url` | 완성된 영상을 제공하는 URL |

## 환경 구성

| 변수 | 설명 | 기본값 |
| :---: | --- | :---: |
| `PYTHON` | 링크 정보를 읽고 카메라를 맞추고 분석하고 렌더하는 스크립트를 실행할 Python입니다. Windows에서는 `uv run`으로 실행해도 `python`이 기본 설치본으로 잡히므로 `.env`에 `PYTHON=./.venv/Scripts/python.exe`를 적습니다. | `python` |
| `RENDER_BATCH_SIZE` | 동시에 렌더할 세그먼트 수입니다. 세그먼트마다 ffmpeg 재인코딩이 따로 돌아서 값을 늘리면 CPU가 가장 먼저 한계에 닿습니다. | `4` |
| `INSIGHTFACE_DEVICE` | 얼굴 검출을 돌릴 장치입니다. `cpu`를 주면 GPU를 쓰지 않지만 컷 계획을 위한 영상 분석도 함께 느려집니다. | `cuda` |
| `INSIGHTFACE_MAX_CONCURRENT_COUNT` | 동시에 돌릴 얼굴 검출 요청 수입니다. 영상 분석이 한 모델을, 렌더와 `focus_images` 임베딩이 다른 모델을 쓰고 이 값은 모델마다 적용됩니다. `0`이면 제한이 없습니다. | `1` |
| `BROWSER_CHANNEL` | 로그인할 때 띄울 브라우저입니다. | `chrome` |
| `BROWSER_PERSISTENT_DIR` | 로그인 상태를 남겨 둘 브라우저 프로필의 절대 경로입니다. 비우면 서비스가 꺼질 때 로그인도 함께 사라집니다. | ✗ |
| `NPM` | 에디터 개발 서버를 설치하고 띄울 `npm`입니다. Windows에서는 `.env`에 `NPM=npm.cmd`를 적습니다. | `npm` |
| `PORT` | HTTP API 포트입니다. | `8080` |
| `WEB_PORT` | 핫 리로드되는 에디터 개발 서버 포트입니다. | `5173` |

## 참고 사항

- 각 사이트의 이용약관을 지키고 권리가 있는 영상만 사용하세요.
- 워크플로가 녹화본 오디오로 카메라를 맞추므로 받거나 열기에 성공한 첫 번째 카메라가 동기화 기준입니다. 박을 찾는 오디오와 완성된 영상의 사운드트랙도 이 카메라의 오디오입니다.
- 편집으로 중간이 잘린 영상도 구간별로 다시 맞추고 첫 번째 카메라와 소리가 맞지 않는 구간에서는 그 카메라를 쓰지 않습니다. 날짜가 다른 무대처럼 라이브 보컬이 다르면 맞는 구간이 줄어 일부 카메라가 덜 나올 수 있습니다.
- 카메라마다 프레임레이트와 해상도가 달라도 첫 번째 카메라의 프레임레이트와 출력 크기로 맞춰 렌더합니다.
- 내려받거나 올린 영상은 `uploads/`에, 렌더 중간 파일은 `.cache/`에, 완성된 영상과 썸네일은 `.output/`에 쌓이므로 필요 없는 파일은 직접 지우세요.
- HTTP에서 `output_only`를 켜고 실행할 때 로그인한 세션이 필요한 링크를 만나면 태스크가 멈추고 `task_id`가 담긴 `202` 응답이 옵니다. 로그인한 뒤 `POST /api/tasks/<task_id>/resume`에 `{}`를 보내 재개하세요.
