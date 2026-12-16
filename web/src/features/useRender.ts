import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { Api } from '../lib/api.ts'
import type { RenderInput } from '../lib/camera.ts'
import { DEFAULT_DISSOLVE } from '../lib/cut.ts'
import { messages } from '../lib/i18n.ts'
import {
  applyJobEvent,
  emptyProgress,
  pauseProgress,
  resumeProgress,
  stopRunningLines,
  withPlan,
  type EditPlan,
  type RenderProgress,
} from '../lib/progress.ts'
import { readStorage, writeStorage } from '../lib/storage.ts'
import {
  normalizeStatus,
  type JobEvent,
  type StartedTask,
  type TaskState,
} from '../lib/websocket-client.ts'
import { claimInterruptedWork } from '../lib/work-lock.ts'

export const RENDER_TASK_STORAGE_KEY = 'crosscut/render-task'
export const RENDER_VIEW_STORAGE_KEY = 'crosscut/render-view'
const FALLBACK_FILE_NAME = 'crosscut.mp4'

export const RENDER_MESSAGES = messages.render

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
const SETTLED_KINDS: readonly RenderView['kind'][] = ['done', 'cancelled', 'failed', 'disconnected']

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
  dissolveDuration?: number
  input?: RenderInput
  plan?: EditPlan
}

interface StartedStage extends RenderStage {
  taskId: string
}

interface RememberedStage extends RenderStage {
  taskId?: string
  cancelRequested?: boolean
}

interface SavedRender {
  view: RenderView
  progress: RenderProgress
}

function rememberTask(record: RememberedStage) {
  writeStorage('localStorage', RENDER_TASK_STORAGE_KEY, JSON.stringify(record))
}

function forgetTask() {
  writeStorage('localStorage', RENDER_TASK_STORAGE_KEY, null)
}

function rememberedTask(): RememberedStage | null {
  const stored = readStorage('localStorage', RENDER_TASK_STORAGE_KEY)

  if (!stored) return null

  try {
    const record = JSON.parse(stored) as RememberedStage

    if (!record || (record.stage !== 'plan' && record.stage !== 'render')) return null

    return record.taskId === undefined || typeof record.taskId === 'string' ? record : null
  } catch {
    return null
  }
}

function rememberCancel(cancelRequested: boolean) {
  const record = rememberedTask()

  if (record) rememberTask({ ...record, cancelRequested })
}

function savedRender(): SavedRender | null {
  const stored = readStorage('localStorage', RENDER_VIEW_STORAGE_KEY)

  if (!stored) return null

  try {
    const saved = JSON.parse(stored) as SavedRender
    const known = [...BUSY_KINDS, ...SETTLED_KINDS].includes(saved?.view?.kind)

    return known && Array.isArray(saved.progress?.lines) ? saved : null
  } catch {
    return null
  }
}

function initialView(): RenderView {
  const saved = savedRender()

  if (!saved || (isRenderBusy(saved.view) && !rememberedTask())) return HIDDEN

  return saved.view
}

function initialProgress(): RenderProgress {
  const saved = savedRender()

  if (!saved) return emptyProgress()

  if (rememberedTask()) return saved.progress

  return stopRunningLines(saved.progress)
}

function plannedEdit(output: unknown): Pick<RenderStage, 'plan'> | null {
  const { plan } = (output ?? {}) as { plan?: EditPlan }

  if (!plan || !Array.isArray(plan.segments)) return null

  return { plan }
}

function isInterrupted(state: TaskState): boolean {
  return normalizeStatus(state.status) === 'interrupted'
}

export function useRender({ api }: { api: Api }): RenderController {
  const [view, setView] = useState<RenderView>(initialView)
  const [progress, setProgress] = useState<RenderProgress>(initialProgress)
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

  useEffect(() => {
    writeStorage(
      'localStorage',
      RENDER_VIEW_STORAGE_KEY,
      view.kind === 'hidden' ? null : JSON.stringify({ view, progress }),
    )
  }, [view, progress])

  const show = useCallback((next: RenderView) => {
    if (!mounted.current) return

    setView(next)
    setProgress((current) =>
      next.kind === 'waiting' ? pauseProgress(current) : resumeProgress(current),
    )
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
          next = {
            stage: 'render',
            glowIntensity: record.glowIntensity,
            dissolveDuration: record.dissolveDuration,
            ...edit,
          }
          return next
        }

        forgetTask()
        track((current) => stopRunningLines(current))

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
        track((current) => stopRunningLines(current))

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

      rememberTask(stage)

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
      rememberTask({ ...record, cancelRequested: cancelRequested.current })
      report(started as TaskState)

      const following = follow(record, false)

      if (cancelRequested.current) {
        try {
          await api.cancelTask(started.task_id)
        } catch {
          if (activeTaskId.current === started.task_id) {
            cancelRequested.current = false
            rememberCancel(false)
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

      track((current) => withPlan(current, plan))
      activeTaskId.current = null

      await launch(
        () =>
          api.startRender({
            plan,
            glow_intensity: stage.glowIntensity,
            dissolve_duration: stage.dissolveDuration ?? DEFAULT_DISSOLVE,
          }),
        stage,
      )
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
        dissolveDuration: input.dissolve_duration,
        input,
      })

      if (next) await render(next)
    },
    [api, launch, render, show, track],
  )

  const reattach = useCallback(async () => {
    if (!(await claimInterruptedWork())) return

    const record = rememberedTask()

    if (!record || inProgress.current) return

    const { taskId } = record

    if (!taskId) {
      forgetTask()
      show({ kind: 'disconnected' })
      return
    }

    const saved = savedRender()

    inProgress.current = true
    activeTaskId.current = taskId
    cancelRequested.current = Boolean(record.cancelRequested)
    resumeRequested.current = false
    track(() => {
      if (saved) return saved.progress

      const reattached = emptyProgress(true)

      return record.plan ? withPlan(reattached, record.plan) : reattached
    })
    show({ kind: cancelRequested.current ? 'cancelling' : 'running' })

    const next = await follow({ ...record, taskId }, true)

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
    rememberCancel(true)
    show({ kind: 'cancelling' })

    try {
      if (taskId) await api.cancelTask(taskId)
    } catch {
      if (activeTaskId.current !== taskId) return

      cancelRequested.current = false
      rememberCancel(false)
      show({ kind: 'disconnected' })
    }
  }, [api, show])

  const close = useCallback(() => show(HIDDEN), [show])

  return useMemo(
    () => ({ view, progress, start, reattach, resume, cancel, close }),
    [view, progress, start, reattach, resume, cancel, close],
  )
}
