import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { Api } from '../lib/api.ts'
import type { RenderInput } from '../lib/camera.ts'
import {
  applyJobEvent,
  emptyProgress,
  withPlan,
  type EditPlan,
  type ResolvedCameras,
  type RenderProgress,
} from '../lib/progress.ts'
import { readStorage, writeStorage } from '../lib/storage.ts'
import {
  normalizeStatus,
  type JobEvent,
  type StartedTask,
  type TaskState,
} from '../lib/websocket-client.ts'

export const RENDER_TASK_STORAGE_KEY = 'crosscut/render-task'
const FALLBACK_FILE_NAME = 'crosscut.mp4'

export const RENDER_MESSAGES = {
  running: '영상을 만들고 있어요.',
  cancelling: '취소하는 중이에요.',
  resuming: '이어서 만드는 중이에요.',
  waiting:
    '새로 열린 브라우저 창에서 로그인을 기다리고 있어요. 로그인한 뒤 이어서 만들기를 눌러 주세요.',
  done: '영상을 만들었어요.',
  cancelled: '영상 만들기를 취소했어요.',
  failed: '영상을 만들지 못했어요. 영상 서버 로그에서 실패한 단계를 확인한 뒤 다시 만들어 주세요.',
  disconnected: '영상 서버와 연결이 끊겼어요. 영상 서버가 실행 중인지 확인해 주세요.',
} as const

export interface RenderOutput {
  url?: string
  path?: string
}

export type RenderView =
  | { kind: 'hidden' }
  | { kind: 'running' }
  | { kind: 'cancelling' }
  | { kind: 'resuming' }
  | { kind: 'waiting' }
  | { kind: 'done'; output: RenderOutput }
  | { kind: 'cancelled' }
  | { kind: 'failed' }
  | { kind: 'disconnected' }

export interface RenderController {
  view: RenderView
  progress: RenderProgress
  start: (input: RenderInput) => Promise<void>
  reattach: () => Promise<void>
  resume: () => Promise<void>
  cancel: () => Promise<void>
  close: () => void
}

const HIDDEN: RenderView = { kind: 'hidden' }
const BUSY_KINDS: readonly RenderView['kind'][] = ['running', 'cancelling', 'resuming', 'waiting']

export function isRenderBusy(view: RenderView): boolean {
  return BUSY_KINDS.includes(view.kind)
}

export function outputFileName(output: RenderOutput): string {
  const segments = String(output.path || '').split(/[\\/]/)

  return segments[segments.length - 1] || FALLBACK_FILE_NAME
}

interface RenderStage {
  stage: 'plan' | 'render'
  glowIntensity: number
  plan?: EditPlan
  cameras?: ResolvedCameras
}

interface StartedStage extends RenderStage {
  taskId: string
}

function rememberTask(record: StartedStage) {
  writeStorage('sessionStorage', RENDER_TASK_STORAGE_KEY, JSON.stringify(record))
}

function forgetTask() {
  writeStorage('sessionStorage', RENDER_TASK_STORAGE_KEY, null)
}

function rememberedTask(): StartedStage | null {
  const stored = readStorage('sessionStorage', RENDER_TASK_STORAGE_KEY)

  if (!stored) return null

  try {
    const record = JSON.parse(stored) as StartedStage

    return record && typeof record.taskId === 'string' ? record : null
  } catch {
    return null
  }
}

function plannedEdit(output: unknown): Pick<RenderStage, 'plan' | 'cameras'> | null {
  const { plan, cameras } = (output ?? {}) as { plan?: EditPlan; cameras?: unknown }

  if (!plan || !Array.isArray(plan.segments)) return null

  return Array.isArray(cameras) ? { plan, cameras } : { plan }
}

function isInterrupted(state: TaskState): boolean {
  return normalizeStatus(state.status) === 'interrupted'
}

export function useRender({ api }: { api: Api }): RenderController {
  const [view, setView] = useState<RenderView>(HIDDEN)
  const [progress, setProgress] = useState<RenderProgress>(() => emptyProgress())
  const mounted = useRef(false)
  const activeTaskId = useRef<string | null>(null)
  const inProgress = useRef(false)
  const cancelRequested = useRef(false)
  const resumeRequested = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  const show = useCallback((next: RenderView) => {
    if (mounted.current) setView(next)
  }, [])

  const track = useCallback((update: (current: RenderProgress) => RenderProgress) => {
    if (mounted.current) setProgress(update)
  }, [])

  const report = useCallback(
    (state: TaskState) => {
      if (cancelRequested.current) return

      if (isInterrupted(state) && !resumeRequested.current) {
        show({ kind: 'waiting' })
        return
      }

      if (!isInterrupted(state)) resumeRequested.current = false

      show({ kind: 'running' })
    },
    [show],
  )

  const follow = useCallback(
    async (record: StartedStage, reattaching: boolean): Promise<RenderStage | null> => {
      const { taskId } = record
      const owns = () => activeTaskId.current === taskId
      let reported = false
      let next: RenderStage | null = null

      try {
        const final = await api.watchTask(
          taskId,
          (state) => {
            if (!owns()) return

            reported = true
            report(state)
          },
          (event: JobEvent) => {
            if (owns()) track((current) => applyJobEvent(current, event))
          },
        )

        if (!owns()) return null

        const status = normalizeStatus(final.status)
        const edit = status === 'completed' && record.stage === 'plan' && plannedEdit(final.output)

        if (edit && !cancelRequested.current) {
          next = { stage: 'render', glowIntensity: record.glowIntensity, ...edit }
          return next
        }

        forgetTask()

        if (status === 'completed' && record.stage === 'render') {
          show({ kind: 'done', output: (final.output ?? {}) as RenderOutput })
        } else if (status === 'cancelled' || (status === 'completed' && cancelRequested.current)) {
          show({ kind: 'cancelled' })
        } else {
          show({ kind: 'failed' })
        }
      } catch {
        if (!owns()) return null

        forgetTask()

        if (reported || !reattaching) show({ kind: 'disconnected' })
        else show(HIDDEN)
      } finally {
        if (owns() && !next) {
          inProgress.current = false
          activeTaskId.current = null
          cancelRequested.current = false
          resumeRequested.current = false
        }
      }

      return null
    },
    [api, report, show, track],
  )

  const launch = useCallback(
    async (begin: () => Promise<StartedTask>, stage: RenderStage): Promise<RenderStage | null> => {
      let started

      try {
        started = await begin()
      } catch {
        inProgress.current = false
        activeTaskId.current = null
        forgetTask()
        show({ kind: 'disconnected' })
        return null
      }

      const record = { ...stage, taskId: started.task_id }

      activeTaskId.current = started.task_id
      rememberTask(record)
      report(started as TaskState)

      const following = follow(record, false)

      if (cancelRequested.current) {
        try {
          await api.cancelTask(started.task_id)
        } catch {
          if (activeTaskId.current === started.task_id) {
            cancelRequested.current = false
            show({ kind: 'disconnected' })
          }
        }
      }

      return following
    },
    [api, follow, report, show],
  )

  const render = useCallback(
    async (stage: RenderStage) => {
      const plan = stage.plan as EditPlan

      track((current) => withPlan(current, plan, stage.cameras))
      activeTaskId.current = null

      await launch(() => api.startRender({ plan, glow_intensity: stage.glowIntensity }), stage)
    },
    [api, launch, track],
  )

  const start = useCallback(
    async (input: RenderInput) => {
      if (inProgress.current) return

      inProgress.current = true
      activeTaskId.current = null
      cancelRequested.current = false
      resumeRequested.current = false
      track(() => emptyProgress())
      show({ kind: 'running' })

      const next = await launch(() => api.startPlan(input), {
        stage: 'plan',
        glowIntensity: input.glow_intensity,
      })

      if (next) await render(next)
    },
    [api, launch, render, show, track],
  )

  const reattach = useCallback(async () => {
    const record = rememberedTask()

    if (!record || inProgress.current) return

    inProgress.current = true
    activeTaskId.current = record.taskId
    track(() => {
      const reattached = emptyProgress(true)

      return record.plan ? withPlan(reattached, record.plan, record.cameras) : reattached
    })
    show({ kind: 'running' })

    const next = await follow(record, true)

    if (next) await render(next)
  }, [follow, render, show, track])

  const resume = useCallback(async () => {
    const taskId = activeTaskId.current

    resumeRequested.current = true
    show({ kind: 'resuming' })

    try {
      if (taskId) await api.resumeTask(taskId)
    } catch {
      if (activeTaskId.current !== taskId) return

      resumeRequested.current = false
      show({ kind: 'disconnected' })
    }
  }, [api, show])

  const cancel = useCallback(async () => {
    const taskId = activeTaskId.current

    cancelRequested.current = true
    show({ kind: 'cancelling' })

    try {
      if (taskId) await api.cancelTask(taskId)
    } catch {
      if (activeTaskId.current !== taskId) return

      cancelRequested.current = false
      show({ kind: 'disconnected' })
    }
  }, [api, show])

  const close = useCallback(() => show(HIDDEN), [show])

  return useMemo(
    () => ({ view, progress, start, reattach, resume, cancel, close }),
    [view, progress, start, reattach, resume, cancel, close],
  )
}
