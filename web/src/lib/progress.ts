import { messages } from './i18n.ts'
import type { JobEvent } from './websocket-client.ts'

export const STAGE_LABELS: Readonly<Record<string, string>> = messages.stages

const RENDER_LINE_KEY = 'render-cut-edit/render-segments'
const RENDERED_SEGMENT_KEY = 'render-segment/encode-segment'

export interface ProgressLine {
  key: string
  label: string
  status: 'running' | 'done' | 'failed' | 'stopped'
  startedAt?: number
  endedAt?: number
  error?: string
}

export interface RenderProgress {
  lines: ProgressLine[]
  segmentCount: number
  renderedCount: number
  reattached: boolean
  pausedAt?: number
  resumedAt?: number
}

export interface EditPlan {
  segments: { source_index: number; start_time: number; end_time: number }[]
}

export function emptyProgress(reattached = false): RenderProgress {
  return { lines: [], segmentCount: 0, renderedCount: 0, reattached }
}

function settledLine(line: ProgressLine, event: JobEvent, now: number): ProgressLine {
  if (event.event === 'completed') return { ...line, status: 'done', endedAt: now }

  if (event.event === 'failed') {
    return {
      ...line,
      status: 'failed',
      endedAt: now,
      ...(event.error ? { error: event.error } : {}),
    }
  }

  if (event.event === 'cancelled') return { ...line, status: 'stopped', endedAt: now }

  return line
}

export function stopRunningLines(
  progress: RenderProgress,
  now: number = Date.now(),
): RenderProgress {
  const { pausedAt, ...rest } = progress
  const endedAt = pausedAt ?? now

  return {
    ...rest,
    lines: progress.lines.map((line) =>
      line.status === 'running' ? { ...line, status: 'stopped', endedAt } : line,
    ),
  }
}

export function pauseProgress(progress: RenderProgress, now: number = Date.now()): RenderProgress {
  return progress.pausedAt === undefined ? { ...progress, pausedAt: now } : progress
}

export function resumeProgress(progress: RenderProgress, now: number = Date.now()): RenderProgress {
  const { pausedAt, ...rest } = progress

  if (pausedAt === undefined) return progress

  const pause = now - pausedAt

  return {
    ...rest,
    resumedAt: now,
    lines: progress.lines.map((line) =>
      line.status === 'running' && line.startedAt !== undefined
        ? { ...line, startedAt: line.startedAt + pause }
        : line,
    ),
  }
}

export function applyJobEvent(
  progress: RenderProgress,
  event: JobEvent,
  clock: number = Date.now(),
): RenderProgress {
  const now = progress.pausedAt ?? clock
  const key = `${event.workflow_id}/${event.job_id}`

  if (key === RENDERED_SEGMENT_KEY && event.event === 'completed') {
    return { ...progress, renderedCount: progress.renderedCount + 1 }
  }

  const label = STAGE_LABELS[key]

  if (!label) return progress

  const existing = progress.lines.find((line) => line.key === key)

  if (event.event === 'started') {
    if (existing) return progress

    return {
      ...progress,
      lines: [...progress.lines, { key, label, status: 'running', startedAt: now }],
    }
  }

  const line: ProgressLine = existing ?? { key, label, status: 'running' }
  const settled = settledLine(line, event, now)
  const lines = existing
    ? progress.lines.map((current) => (current === existing ? settled : current))
    : [...progress.lines, settled]

  return { ...progress, lines }
}

export function withPlan(progress: RenderProgress, plan: EditPlan): RenderProgress {
  return { ...progress, segmentCount: plan.segments.length }
}

export function elapsedText(line: ProgressLine, now: number): string {
  if (typeof line.startedAt !== 'number') return ''

  const seconds = Math.max(0, Math.floor(((line.endedAt ?? now) - line.startedAt) / 1000))
  const minutes = Math.floor(seconds / 60)

  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

export function progressLabel(progress: RenderProgress, line: ProgressLine): string {
  if (line.key !== RENDER_LINE_KEY || !progress.segmentCount) return line.label

  return `${line.label} ${progress.renderedCount}/${progress.segmentCount}`
}
