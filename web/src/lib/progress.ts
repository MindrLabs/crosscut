import { cameraNumber } from './camera.ts'
import type { JobEvent } from './websocket-client.ts'

export const STAGE_LABELS: Readonly<Record<string, string>> = {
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
}

const RENDER_LINE_KEY = 'render-cut-edit/render-segments'
const RENDERED_SEGMENT_KEY = 'render-segment/encode-segment'

export interface ProgressLine {
  key: string
  label: string
  status: 'running' | 'done' | 'failed'
  elapsed?: number
  error?: string
}

export interface TimelineSegment {
  cameraNumber: string
  duration: number
}

export interface RenderProgress {
  lines: ProgressLine[]
  segments: TimelineSegment[]
  renderedCount: number
  reattached: boolean
}

export interface EditPlan {
  segments: { source_index: number; start_time: number; end_time: number }[]
}

export type ResolvedCameras = readonly (string | null)[]

export function emptyProgress(reattached = false): RenderProgress {
  return { lines: [], segments: [], renderedCount: 0, reattached }
}

function settledLine(line: ProgressLine, event: JobEvent): ProgressLine {
  if (event.event === 'completed') {
    return { ...line, status: 'done', ...(event.elapsed != null ? { elapsed: event.elapsed } : {}) }
  }

  if (event.event === 'failed') {
    return { ...line, status: 'failed', ...(event.error ? { error: event.error } : {}) }
  }

  return line
}

export function applyJobEvent(progress: RenderProgress, event: JobEvent): RenderProgress {
  const key = `${event.workflow_id}/${event.job_id}`

  if (key === RENDERED_SEGMENT_KEY && event.event === 'completed') {
    return { ...progress, renderedCount: progress.renderedCount + 1 }
  }

  const label = STAGE_LABELS[key]

  if (!label) return progress

  const existing = progress.lines.find((line) => line.key === key)

  if (event.event === 'started') {
    if (existing) return progress

    return { ...progress, lines: [...progress.lines, { key, label, status: 'running' }] }
  }

  const line = existing ?? { key, label, status: 'running' }
  const settled = settledLine(line, event)
  const lines = existing
    ? progress.lines.map((current) => (current === existing ? settled : current))
    : [...progress.lines, settled]

  return { ...progress, lines }
}

export function withPlan(
  progress: RenderProgress,
  plan: EditPlan,
  cameras?: ResolvedCameras,
): RenderProgress {
  const resolved = cameras?.flatMap((path, index) => (path ? [index] : []))

  return {
    ...progress,
    segments: plan.segments.map((segment) => ({
      cameraNumber: cameraNumber(resolved?.[segment.source_index] ?? segment.source_index),
      duration: segment.end_time - segment.start_time,
    })),
  }
}

export function progressLabel(progress: RenderProgress, line: ProgressLine): string {
  if (line.key !== RENDER_LINE_KEY || !progress.segments.length) return line.label

  return `${line.label} ${progress.renderedCount}/${progress.segments.length}`
}
