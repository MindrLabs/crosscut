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
    cameraEditor: '카메라 편집',
    cutSpeed: '컷 속도',
    glow: '발광',
    dissolve: '디졸브',
    ratio: '화면 비율',
    resolution: '해상도',
    start: '영상 만들기',
  },
  cut: {
    speeds: { fast: '빠르게', normal: '보통', slow: '느리게' },
    glowLevels: { 0: '끔', 0.3: '약하게', 0.6: '보통', 1: '강하게' },
    dissolveLevels: { 0: '끔', 0.1: '약하게', 0.2: '보통', 0.33: '강하게' },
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
  notice: {
    invalidLink: 'http:// 나 https:// 로 시작하는 링크를 넣어 주세요.',
    link: (label: string) =>
      `${label}의 링크 정보를 읽지 못했어요. 로그인이 필요한 사이트면 영상을 만들 때 로그인 창이 열려요.`,
    file: (label: string) => `${label}의 영상 파일을 읽지 못했어요. 영상 파일인지 확인해 주세요.`,
    pending: '원본을 읽는 중이에요. 끝나면 영상 만들기를 다시 눌러 주세요.',
    tooFew: '원본이 있는 카메라가 두 대 이상 있어야 해요.',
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
    download: '내려받기',
    resume: '이어서 만들기',
  },
  stages: {
    'plan-crosscut/prepare-cameras': '카메라 영상 준비',
    'detect-cut-plan/sync-sources': '소리로 카메라 맞추기',
    'detect-cut-plan/measure-camera-motion': '카메라 움직임 찾기',
    'detect-cut-plan/score-analysis-chunks': '얼굴 찾기',
    'detect-cut-plan/track-beats': '박자 찾기',
    'detect-cut-plan/build-edit-plan': '컷 계획 세우기',
    'render-cut-edit/render-segments': '컷 렌더',
    'render-cut-edit/concatenate-segments': '컷 이어 붙이기',
    'render-cut-edit/lay-soundtrack': '소리 입히기',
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
    cameraEditor: '编辑机位',
    cutSpeed: '切换速度',
    glow: '光晕',
    dissolve: '叠化',
    ratio: '画面比例',
    resolution: '分辨率',
    start: '生成视频',
  },
  cut: {
    speeds: { fast: '快', normal: '适中', slow: '慢' },
    glowLevels: { 0: '关', 0.3: '弱', 0.6: '中', 1: '强' },
    dissolveLevels: { 0: '关', 0.1: '弱', 0.2: '中', 0.33: '强' },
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
  notice: {
    invalidLink: '请输入以 http:// 或 https:// 开头的链接。',
    link: (label: string) =>
      `无法读取${label}的链接信息。如果该网站需要登录，生成视频时会弹出登录窗口。`,
    file: (label: string) => `无法读取${label}的视频文件，请确认它是视频文件。`,
    pending: '正在读取源视频，完成后请再次点击“生成视频”。',
    tooFew: '至少需要两个有源视频的机位。',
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
    download: '下载',
    resume: '继续生成',
  },
  stages: {
    'plan-crosscut/prepare-cameras': '准备机位视频',
    'detect-cut-plan/sync-sources': '按声音对齐机位',
    'detect-cut-plan/measure-camera-motion': '检测镜头运动',
    'detect-cut-plan/score-analysis-chunks': '寻找人脸',
    'detect-cut-plan/track-beats': '检测节拍',
    'detect-cut-plan/build-edit-plan': '规划剪辑',
    'render-cut-edit/render-segments': '渲染镜头',
    'render-cut-edit/concatenate-segments': '拼接镜头',
    'render-cut-edit/lay-soundtrack': '添加音轨',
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
    cameraEditor: 'Edit camera',
    cutSpeed: 'Cut speed',
    glow: 'Glow',
    dissolve: 'Dissolve',
    ratio: 'Aspect ratio',
    resolution: 'Resolution',
    start: 'Make video',
  },
  cut: {
    speeds: { fast: 'Fast', normal: 'Normal', slow: 'Slow' },
    glowLevels: { 0: 'Off', 0.3: 'Low', 0.6: 'Medium', 1: 'High' },
    dissolveLevels: { 0: 'Off', 0.1: 'Low', 0.2: 'Medium', 0.33: 'High' },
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
  notice: {
    invalidLink: 'Enter a link that starts with http:// or https://.',
    link: (label: string) =>
      `Couldn't read the link for ${label}. If the site needs a login, a login window will open when you make the video.`,
    file: (label: string) =>
      `Couldn't read the video file for ${label}. Make sure it's a video file.`,
    pending: 'Still reading sources. Press Make video again once they finish.',
    tooFew: 'At least two cameras need a source.',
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
    download: 'Download',
    resume: 'Resume',
  },
  stages: {
    'plan-crosscut/prepare-cameras': 'Preparing camera videos',
    'detect-cut-plan/sync-sources': 'Syncing cameras by audio',
    'detect-cut-plan/measure-camera-motion': 'Detecting camera motion',
    'detect-cut-plan/score-analysis-chunks': 'Finding faces',
    'detect-cut-plan/track-beats': 'Detecting beats',
    'detect-cut-plan/build-edit-plan': 'Planning cuts',
    'render-cut-edit/render-segments': 'Rendering cuts',
    'render-cut-edit/concatenate-segments': 'Joining cuts',
    'render-cut-edit/lay-soundtrack': 'Adding audio',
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
