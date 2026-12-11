export const LOCALES = ['ko', 'zh', 'en'] as const

export type Locale = (typeof LOCALES)[number]

const FALLBACK_LOCALE: Locale = 'en'

const ko = {
  common: {
    remove: '삭제',
    close: '닫기',
    cancel: '취소',
    editing: '편집 중',
  },
  app: {
    composition: '영상 구성',
    focusEditor: '따라갈 사람 편집',
    cameraEditor: '카메라 편집',
    cutSpeed: '컷 속도',
    glow: '발광',
    ratio: '화면 비율',
    start: '영상 만들기',
  },
  cut: {
    speeds: { fast: '빠르게', normal: '보통', slow: '느리게' },
    speedHint: (minimum: number, maximum: number) => `${minimum}–${maximum}마디마다 바뀌어요`,
    glowLevels: { 0: '끔', 0.3: '약하게', 0.6: '보통', 1: '강하게' },
  },
  camera: {
    numbered: (number: string) => `카메라 ${number}`,
    unnamed: '카메라',
    add: '카메라 추가',
    reading: '원본을 읽는 중이에요.',
    noThumbnail: '첫 장면을 가져오지 못했어요. 영상은 그대로 만들 수 있어요.',
    empty: '영상 링크를 넣거나 파일을 고르면 첫 장면이 여기 보여요.',
    minimum: '카메라는 두 대 이상 있어야 해요.',
    source: '원본',
    link: '영상 링크',
    chooseFile: '파일 고르기',
    name: '이름',
  },
  focus: {
    title: '따라갈 사람',
    modeGroup: '따라갈 방식',
    autoTitle: '자동',
    autoBody: '컷이 바뀔 때 앞 영상의 얼굴과 같은 사람을 다음 영상에서 찾아 이어요.',
    personTitle: '한 사람',
    personBody: '컷마다 얼굴 사진을 올린 사람부터 찾아 따라가요.',
    photos: '얼굴 사진',
    photosHint: '한 사람만 나온 정면 사진 2–3장이 가장 정확해요.',
    uploading: '올리는 중이에요',
    removePhoto: (name: string) => `${name} 삭제`,
    addPhotos: '+ 사진 올리기',
    noteStatus: '참고',
    noteBody:
      '이 사람이 안 보이는 컷은 자동 방식으로 이어요. 그것도 못 찾으면 그 컷은 확대 없이 전체 화면으로 시작해요.',
    autoLead:
      '입력할 것이 없어요. 앞 영상의 마지막 프레임에서 가장 큰 얼굴을 고르고, 다음 영상의 첫 프레임에서 같은 사람을 찾아 그 자리에서 확대를 풀어요.',
    autoNote: '같은 사람이 없으면 그 컷은 확대 없이 전체 화면으로 시작해요.',
    autoHint: '컷마다 같은 사람을 자동으로 이어요',
    emptyHint: '얼굴 사진을 올려야 따라갈 수 있어요',
    countHint: (count: number) => `사진 ${count}장으로 한 사람만 따라가요`,
  },
  notice: {
    invalidLink: 'http:// 나 https:// 로 시작하는 링크를 넣어 주세요.',
    link: (label: string) =>
      `${label}의 링크 정보를 읽지 못했어요. 로그인이 필요한 사이트면 영상을 만들 때 로그인 창이 열려요.`,
    file: (label: string) => `${label}의 영상 파일을 읽지 못했어요. 영상 파일인지 확인해 주세요.`,
    pending: '원본을 읽는 중이에요. 끝나면 영상 만들기를 다시 눌러 주세요.',
    tooFew: '원본이 있는 카메라가 두 대 이상 있어야 해요.',
    focusFile: (name: string) => `${name}을 올리지 못했어요. 이미지 파일인지 확인해 주세요.`,
    focusPending: '얼굴 사진을 올리는 중이에요. 끝나면 영상 만들기를 다시 눌러 주세요.',
    focusEmpty: '따라갈 사람의 얼굴 사진을 한 장 이상 올려 주세요.',
  },
  render: {
    running: '영상을 만들고 있어요.',
    cancelling: '취소하는 중이에요.',
    resuming: '이어서 만드는 중이에요.',
    waiting:
      '새로 열린 브라우저 창에서 로그인을 기다리고 있어요. 로그인한 뒤 이어서 만들기를 눌러 주세요.',
    done: '영상을 만들었어요.',
    doneAt: (path: string) => `영상을 만들었어요. 서버의 ${path}에 저장했어요.`,
    cancelled: '영상 만들기를 취소했어요.',
    failed:
      '영상을 만들지 못했어요. 영상 서버 로그에서 실패한 단계를 확인한 뒤 다시 만들어 주세요.',
    disconnected: '영상 서버와 연결이 끊겼어요. 영상 서버가 실행 중인지 확인해 주세요.',
    reattached: '앞 단계 기록은 새로고침해서 보이지 않아요.',
    timeline: '컷 타임라인',
    download: '내려받기',
    resume: '이어서 만들기',
    elapsedMinutes: (minutes: number, seconds: number) => `${minutes}분 ${seconds}초`,
    elapsedSeconds: (seconds: number) => `${seconds}초`,
  },
  stages: {
    'plan-crosscut/resolve-cameras': '카메라 영상 준비',
    'plan-crosscut/fit-cameras': '카메라 영상 크기 맞추기',
    'plan-crosscut/embed-focus-person': '얼굴 사진 분석',
    'detect-cut-plan/sync-sources': '소리로 카메라 맞추기',
    'detect-cut-plan/measure-camera-motion': '카메라 움직임 찾기',
    'detect-cut-plan/score-analysis-chunks': '얼굴 찾기',
    'detect-cut-plan/track-beats': '박자 찾기',
    'detect-cut-plan/build-edit-plan': '컷 계획 세우기',
    'render-cut-edit/render-segments': '컷 렌더',
    'render-cut-edit/concatenate-segments': '컷 이어 붙이기',
    'render-cut-edit/lay-soundtrack': '소리 입히기',
    'render-cut-edit/publish': '저장',
  },
}

export type Messages = typeof ko

const zh: Messages = {
  common: {
    remove: '删除',
    close: '关闭',
    cancel: '取消',
    editing: '编辑中',
  },
  app: {
    composition: '视频设置',
    focusEditor: '编辑跟随对象',
    cameraEditor: '编辑机位',
    cutSpeed: '切换速度',
    glow: '光晕',
    ratio: '画面比例',
    start: '生成视频',
  },
  cut: {
    speeds: { fast: '快', normal: '适中', slow: '慢' },
    speedHint: (minimum: number, maximum: number) => `每 ${minimum}–${maximum} 小节切换一次`,
    glowLevels: { 0: '关', 0.3: '弱', 0.6: '中', 1: '强' },
  },
  camera: {
    numbered: (number: string) => `机位 ${number}`,
    unnamed: '机位',
    add: '添加机位',
    reading: '正在读取源视频。',
    noThumbnail: '无法获取第一帧画面，但仍可正常生成视频。',
    empty: '粘贴视频链接或选择文件后，这里会显示第一帧画面。',
    minimum: '至少需要两个机位。',
    source: '源视频',
    link: '视频链接',
    chooseFile: '选择文件',
    name: '名称',
  },
  focus: {
    title: '跟随对象',
    modeGroup: '跟随方式',
    autoTitle: '自动',
    autoBody: '切换镜头时，在下一段视频中找到上一段里的同一个人并接上。',
    personTitle: '指定一人',
    personBody: '每次切换都优先寻找你上传照片中的人并跟随。',
    photos: '人脸照片',
    photosHint: '2–3 张只有此人的正脸照片效果最准确。',
    uploading: '正在上传',
    removePhoto: (name: string) => `删除 ${name}`,
    addPhotos: '+ 上传照片',
    noteStatus: '提示',
    noteBody: '看不到此人的镜头会改用自动方式衔接；如果仍然找不到，该镜头会以不放大的全画面开始。',
    autoLead:
      '无需任何设置。系统会在上一段视频的最后一帧中选出最大的人脸，在下一段视频的第一帧中找到同一个人，并从那个位置开始还原放大。',
    autoNote: '如果找不到同一个人，该镜头会以不放大的全画面开始。',
    autoHint: '每次切换自动衔接同一个人',
    emptyHint: '上传人脸照片后才能跟随',
    countHint: (count: number) => `根据 ${count} 张照片只跟随一个人`,
  },
  notice: {
    invalidLink: '请输入以 http:// 或 https:// 开头的链接。',
    link: (label: string) =>
      `无法读取${label}的链接信息。如果该网站需要登录，生成视频时会弹出登录窗口。`,
    file: (label: string) => `无法读取${label}的视频文件，请确认它是视频文件。`,
    pending: '正在读取源视频，完成后请再次点击“生成视频”。',
    tooFew: '至少需要两个有源视频的机位。',
    focusFile: (name: string) => `无法上传 ${name}，请确认它是图片文件。`,
    focusPending: '人脸照片仍在上传，完成后请再次点击“生成视频”。',
    focusEmpty: '请至少上传一张要跟随的人的人脸照片。',
  },
  render: {
    running: '正在生成视频。',
    cancelling: '正在取消。',
    resuming: '正在继续生成。',
    waiting: '正在等待你在新打开的浏览器窗口中登录。登录后请点击“继续生成”。',
    done: '视频已生成。',
    doneAt: (path: string) => `视频已生成，并已保存到服务器的 ${path}。`,
    cancelled: '已取消生成视频。',
    failed: '视频生成失败。请在视频服务器日志中查看失败的步骤，然后重新生成。',
    disconnected: '与视频服务器的连接已断开，请确认服务器正在运行。',
    reattached: '页面已刷新，之前步骤的记录不再显示。',
    timeline: '镜头时间线',
    download: '下载',
    resume: '继续生成',
    elapsedMinutes: (minutes: number, seconds: number) => `${minutes}分${seconds}秒`,
    elapsedSeconds: (seconds: number) => `${seconds}秒`,
  },
  stages: {
    'plan-crosscut/resolve-cameras': '准备机位视频',
    'plan-crosscut/fit-cameras': '统一机位画面尺寸',
    'plan-crosscut/embed-focus-person': '分析人脸照片',
    'detect-cut-plan/sync-sources': '按声音对齐机位',
    'detect-cut-plan/measure-camera-motion': '检测镜头运动',
    'detect-cut-plan/score-analysis-chunks': '寻找人脸',
    'detect-cut-plan/track-beats': '检测节拍',
    'detect-cut-plan/build-edit-plan': '规划剪辑',
    'render-cut-edit/render-segments': '渲染镜头',
    'render-cut-edit/concatenate-segments': '拼接镜头',
    'render-cut-edit/lay-soundtrack': '添加音轨',
    'render-cut-edit/publish': '保存',
  },
}

const en: Messages = {
  common: {
    remove: 'Remove',
    close: 'Close',
    cancel: 'Cancel',
    editing: 'Editing',
  },
  app: {
    composition: 'Video setup',
    focusEditor: 'Edit person to follow',
    cameraEditor: 'Edit camera',
    cutSpeed: 'Cut speed',
    glow: 'Glow',
    ratio: 'Aspect ratio',
    start: 'Make video',
  },
  cut: {
    speeds: { fast: 'Fast', normal: 'Normal', slow: 'Slow' },
    speedHint: (minimum: number, maximum: number) => `Switches every ${minimum}–${maximum} bars`,
    glowLevels: { 0: 'Off', 0.3: 'Low', 0.6: 'Medium', 1: 'High' },
  },
  camera: {
    numbered: (number: string) => `Camera ${number}`,
    unnamed: 'Camera',
    add: 'Add camera',
    reading: 'Reading the source.',
    noThumbnail: "Couldn't load the first frame. You can still make the video.",
    empty: 'Paste a video link or choose a file to see its first frame here.',
    minimum: 'You need at least two cameras.',
    source: 'Source',
    link: 'Video link',
    chooseFile: 'Choose file',
    name: 'Name',
  },
  focus: {
    title: 'Person to follow',
    modeGroup: 'How to follow',
    autoTitle: 'Auto',
    autoBody:
      'At each cut, finds the person from the previous shot in the next one and picks up from there.',
    personTitle: 'One person',
    personBody: 'At every cut, looks for the person in your face photos first and follows them.',
    photos: 'Face photos',
    photosHint: '2–3 front-facing photos showing only that person work best.',
    uploading: 'Uploading',
    removePhoto: (name: string) => `Remove ${name}`,
    addPhotos: '+ Upload photos',
    noteStatus: 'Note',
    noteBody:
      "Cuts where this person isn't visible fall back to auto. If that finds no one either, the cut starts at full frame without zoom.",
    autoLead:
      'Nothing to set up. It picks the largest face in the last frame of the previous shot, finds the same person in the first frame of the next shot, and zooms out from there.',
    autoNote: "If the same person isn't there, the cut starts at full frame without zoom.",
    autoHint: 'Keeps the same person across cuts automatically',
    emptyHint: 'Upload face photos to follow someone',
    countHint: (count: number) =>
      count === 1
        ? 'Following one person from 1 photo'
        : `Following one person from ${count} photos`,
  },
  notice: {
    invalidLink: 'Enter a link that starts with http:// or https://.',
    link: (label: string) =>
      `Couldn't read the link for ${label}. If the site needs a login, a login window will open when you make the video.`,
    file: (label: string) =>
      `Couldn't read the video file for ${label}. Make sure it's a video file.`,
    pending: 'Still reading sources. Press Make video again once they finish.',
    tooFew: 'At least two cameras need a source.',
    focusFile: (name: string) => `Couldn't upload ${name}. Make sure it's an image file.`,
    focusPending: 'Face photos are still uploading. Press Make video again once they finish.',
    focusEmpty: 'Upload at least one face photo of the person to follow.',
  },
  render: {
    running: 'Making your video.',
    cancelling: 'Cancelling.',
    resuming: 'Resuming.',
    waiting:
      'Waiting for you to log in through the new browser window. After logging in, press Resume.',
    done: 'Your video is ready.',
    doneAt: (path: string) => `Your video is ready. It was saved to ${path} on the server.`,
    cancelled: 'Video making was cancelled.',
    failed:
      "Couldn't make the video. Check the video server log for the step that failed, then try again.",
    disconnected: 'Lost connection to the video server. Make sure the server is running.',
    reattached: 'Earlier steps are hidden because the page was refreshed.',
    timeline: 'Cut timeline',
    download: 'Download',
    resume: 'Resume',
    elapsedMinutes: (minutes: number, seconds: number) => `${minutes}m ${seconds}s`,
    elapsedSeconds: (seconds: number) => `${seconds}s`,
  },
  stages: {
    'plan-crosscut/resolve-cameras': 'Preparing camera videos',
    'plan-crosscut/fit-cameras': 'Matching camera frame sizes',
    'plan-crosscut/embed-focus-person': 'Analyzing face photos',
    'detect-cut-plan/sync-sources': 'Syncing cameras by audio',
    'detect-cut-plan/measure-camera-motion': 'Detecting camera motion',
    'detect-cut-plan/score-analysis-chunks': 'Finding faces',
    'detect-cut-plan/track-beats': 'Detecting beats',
    'detect-cut-plan/build-edit-plan': 'Planning cuts',
    'render-cut-edit/render-segments': 'Rendering cuts',
    'render-cut-edit/concatenate-segments': 'Joining cuts',
    'render-cut-edit/lay-soundtrack': 'Adding audio',
    'render-cut-edit/publish': 'Saving',
  },
}

const DICTIONARIES: Record<Locale, Messages> = { ko, zh, en }

export function detectLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const primary = language.split('-')[0].toLowerCase()

    if (LOCALES.includes(primary as Locale)) return primary as Locale
  }

  return FALLBACK_LOCALE
}

function browserLanguages(): string[] {
  if (typeof navigator === 'undefined') return []

  return [...(navigator.languages ?? []), navigator.language].filter(Boolean)
}

export const locale: Locale = detectLocale(browserLanguages())

export const messages: Messages = DICTIONARIES[locale]
