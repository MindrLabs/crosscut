[English](README.md) · [한국어](README.ko.md) · [中文](README.zh.md)

# Crosscut

같은 공연을 찍은 영상 여러 개를 하나의 교차편집 영상으로 만드는 model-compose 워크플로와 브라우저 에디터입니다. 카메라마다 yt-dlp가 지원하는 사이트의 링크를 넣거나 영상 파일을 올리면 됩니다. 카메라는 노래의 박에서 바뀌고 되도록 줌인·팬·클로즈업 절정과 겹치거나 바로 다음인 박에서 얼굴이 자연스럽게 이어지는 카메라로 넘어갑니다.

![Crosscut 데모](docs/demo.gif)

## 의존성

| 의존성 | 버전 |
| :---: | :---: |
| Python | 3.12 이상 |
| [uv](https://github.com/astral-sh/uv) | ✗ |
| [model-compose](https://github.com/hanyeol/model-compose) | `main`의 `50e4dfd` |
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
| `min_bars`, `max_bars` | 한 카메라가 이어지는 최소·최대 마디 수(4박 기준)이고 기본값은 `2`, `4`입니다. 그 범위 안에서 팬 방향이 부딪히는 전환, 두 컷 전 카메라로 바로 돌아가는 전환, 지금 카메라에서 장면이 바뀐 직후나 다음 카메라에서 장면이 바뀌기 직전의 전환은 피합니다. 나머지 중에서 지금 카메라의 줌인·팬·클로즈업 절정과 겹치거나 바로 다음인 박이나 반 박을 먼저 고르고 없으면 앞뒤 박들보다 두드러지게 센 박을 고릅니다. 하이라이트 점수가 같은 자를 곳 사이에서는 다음 카메라에서 가장 큰 얼굴의 크기·위치와 화면 속 모든 얼굴의 수·크기·배치가 더 잘 이어지는 쪽을 고르며 곡 전체의 컷을 한 번에 정합니다. | `input` | ✓ |
| `highlight_sensitivity` | `0.15`·`0.3`·`0.5`·`0.7` 중 하나이고 기본값은 `0.3`입니다. 값이 클수록 지금 카메라의 줌인·팬·클로즈업이 더 많이 이벤트로 잡혀, 그 움직임이 절정에 이를 때까지 보여 준 뒤 절정과 겹치거나 바로 다음인 박이나 반 박에서 자릅니다. 카메라 영상 안에서 장면이 바뀐 뒤 한 박 안에 시작하거나 절정 전에 장면이 바뀌는 움직임은 이벤트로 치지 않습니다. | `input` | ✓ |
| `transition_duration` | `0`·`0.3`·`0.6`·`1` 중 하나인 줌 전환 길이(초)이고 기본값은 `0.6`입니다. 다음 카메라 얼굴이 더 작으면 다음 컷이 앞 얼굴 크기에서 줌아웃하며 시작합니다. 더 크면 지금 컷 끝에서 얼굴을 다음 컷 얼굴 크기까지 줌인한 뒤 넘어갑니다. 줌은 양쪽 모두 최대 2배이고 얼굴이 움직이면 따라갑니다. 짧은 컷에서는 컷 길이의 절반까지만 줌합니다. `0`이면 그냥 컷으로 넘어갑니다. | `input` | ✓ |
| `glow_intensity` | `0`·`0.3`·`0.6`·`1` 중 하나인 발광 세기이고 기본값은 `0`입니다. 줌인·팬·클로즈업 이벤트가 절정에 이르러 넘어간 컷이 짧게 밝아졌다 0.15초 안에 돌아오고 `0`이면 발광이 없습니다. | `input` | ✓ |
| `dissolve_duration` | `0`·`0.1`·`0.2`·`0.33` 중 하나인 디졸브 길이(초)이고 기본값은 `0`입니다. 모든 컷에서 컷 앞뒤로 절반씩 두 카메라가 겹쳐 지나가는데 짧은 컷에서는 그만큼 짧게 겹치고 `0`이면 디졸브가 없습니다. | `input` | ✓ |

| 응답 필드 | 설명 |
| --- | --- |
| `path` | 완성된 영상의 경로 |
| `url` | 완성된 영상을 제공하는 URL |

## 환경 구성

| 변수 | 설명 | 기본값 |
| :---: | --- | :---: |
| `PYTHON` | 링크 정보를 읽고 카메라를 맞추고 분석하고 렌더하는 스크립트를 실행할 Python입니다. Windows에서는 `uv run`으로 실행해도 `python`이 기본 설치본으로 잡히므로 `.env`에 `PYTHON=./.venv/Scripts/python.exe`를 적습니다. | `python` |
| `CAMERA_BATCH_SIZE` | 동시에 받고 분석용 사본을 만들 카메라 수입니다. 한 카메라를 받는 동안 다른 카메라의 사본을 만들어서 네트워크와 GPU가 함께 일합니다. | `4` |
| `RENDER_BATCH_SIZE` | 동시에 렌더할 세그먼트 수입니다. 세그먼트마다 ffmpeg 재인코딩이 따로 돌아서 값을 늘리면 CPU와 메모리가 먼저 한계에 닿습니다. | `2` |
| `INSIGHTFACE_DEVICE` | 얼굴 검출을 돌릴 장치입니다. `cpu`를 주면 GPU를 쓰지 않지만 컷 계획을 위한 영상 분석도 함께 느려집니다. | `cuda` |
| `INSIGHTFACE_MAX_CONCURRENT_COUNT` | 동시에 돌릴 얼굴 검출 요청 수입니다. 영상 분석과 렌더가 서로 다른 모델을 쓰고 이 값은 모델마다 적용됩니다. `0`이면 제한이 없습니다. | `1` |
| `BROWSER_CHANNEL` | 로그인할 때 띄울 브라우저입니다. | `chrome` |
| `BROWSER_PERSISTENT_DIR` | 로그인 상태를 남겨 둘 브라우저 프로필 경로입니다. 카메라마다 탭을 따로 열지만 이 프로필 하나를 같이 써서 같은 사이트는 한 번만 로그인하면 되고 서비스를 다시 띄워도 로그인이 남습니다. | `.cache/browser` |
| `NPM` | 에디터 개발 서버를 설치하고 띄울 `npm`입니다. Windows에서는 `.env`에 `NPM=npm.cmd`를 적습니다. | `npm` |
| `PORT` | HTTP API 포트입니다. | `8080` |
| `WEB_PORT` | 핫 리로드되는 에디터 개발 서버 포트입니다. | `5173` |

## 파이프라인

```text
카메라마다 prepare-camera
  ├→ resolve-camera(yt-dlp로 링크를 받거나 파일을 열기)
  │    ↓
  │  fit(분석용으로 줄인 사본, NVDEC)
  ↓
sync-sources(오디오로 동기화)
  ├→ measure-camera-motion(줌·팬·장면 전환, ORB + RANSAC)
  ↓
track-beats(곡의 박, 스펙트럼 플럭스)
  ↓
카메라의 구간마다 score-chunk-faces
  ├→ sample-frames(박에 맞춘 프레임)
  │    ↓
  │  detect-faces(antelopev2)
  │    ↓
  │  score-frames(얼굴 크기·정면도·선명도)
  ↓
build-edit-plan(컷 지점과 다음 카메라)
  ↓
세그먼트마다 render-segment
  ├→ sample-face-frames
  │    ↓
  │  detect-faces(antelopev2)
  │    ↓
  │  plan-zoom(줌·발광·디졸브)
  │    ↓
  │  encode-segment(libx264)
  ↓
concatenate-segments(ffmpeg concat)
  ↓
lay-soundtrack(첫 번째 카메라의 오디오)
  ↓
MP4
```

## 참고 사항

- 각 사이트의 이용약관을 지키고 권리가 있는 영상만 사용하세요.
- 워크플로가 녹화본 오디오로 카메라를 맞추므로 받거나 열기에 성공한 첫 번째 카메라가 동기화 기준입니다. 박을 찾는 오디오와 완성된 영상의 사운드트랙도 이 카메라의 오디오입니다.
- 편집으로 중간이 잘린 영상도 구간별로 다시 맞추고 첫 번째 카메라와 소리가 맞지 않는 구간에서는 그 카메라를 쓰지 않습니다. 날짜가 다른 무대처럼 라이브 보컬이 다르면 맞는 구간이 줄어 일부 카메라가 덜 나올 수 있습니다.
- 카메라마다 프레임레이트와 해상도가 달라도 첫 번째 카메라의 프레임레이트와 출력 크기로 맞춰 렌더합니다.
- 긴 변이 640 픽셀을 넘는 카메라 영상은 분석 전에 긴 변을 640 픽셀로 줄인 사본을 원본과 같은 폴더에 한 번 만들어 분석에 쓰고 렌더는 원본으로 합니다. 사본을 만들 때는 원본을 NVIDIA GPU로 디코딩하고 렌더는 원본의 가로와 세로가 모두 출력 크기의 두 배를 넘을 때만 GPU로 디코딩합니다. 회전 정보가 있는 영상과 GPU 디코딩에 실패한 영상은 CPU로 디코딩합니다. CPU로 8K 영상의 사본을 만들면 몇 분이 걸립니다.
- 카메라 움직임은 카메라마다 스레드 하나로 동시에 재고 OpenCV 내부 병렬 처리는 끕니다. 두 병렬 처리가 겹치면 분석이 멈추는 일이 있었습니다.
- 내려받거나 올린 영상은 `uploads/`에, 렌더 중간 파일은 `.cache/`에, 완성된 영상과 썸네일은 `output/`에 쌓이므로 필요 없는 파일은 직접 지우세요.
- HTTP에서 `output_only`를 켜고 실행할 때 로그인한 세션이 필요한 링크를 만나면 태스크가 멈추고 `task_id`가 담긴 `202` 응답이 옵니다. 로그인한 뒤 `POST /api/tasks/<task_id>/resume`에 `{}`를 보내 재개하세요.
