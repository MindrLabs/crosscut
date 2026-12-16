import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Api } from '../lib/api.ts'
import type { RenderInput } from '../lib/camera.ts'
import type { JobEventListener, StateListener, TaskState } from '../lib/websocket-client.ts'
import { RENDER_TASK_STORAGE_KEY, useRender } from './useRender.ts'

const PLAN = {
  segments: [
    { source_index: 0, start_time: 0, end_time: 2 },
    { source_index: 1, start_time: 2, end_time: 3 },
  ],
}

const INPUT: RenderInput = {
  width: 1280,
  height: 720,
  cameras: [],
  min_bars: 2,
  max_bars: 4,
  glow_intensity: 0.3,
  dissolve_duration: 0.2,
}

interface Watch {
  onState?: StateListener
  onJobEvent?: JobEventListener
  finish: (state: { status: string; output?: unknown }) => void
}

function fakeApi() {
  const watches = new Map<string, Watch>()
  const api = {
    linkDefaults: vi.fn(),
    fileDefaults: vi.fn(),
    startPlan: vi.fn(async () => ({ task_id: 'plan-1', status: 'processing' })),
    startRender: vi.fn(async () => ({ task_id: 'render-1', status: 'processing' })),
    watchTask: vi.fn(
      (taskId: string, onState?: StateListener, onJobEvent?: JobEventListener) =>
        new Promise<TaskState>((resolve) => {
          watches.set(taskId, {
            onState,
            onJobEvent,
            finish: (state) => resolve({ ...state, task_id: taskId }),
          })
        }),
    ),
    resumeTask: vi.fn(async () => ({})),
    cancelTask: vi.fn(async () => {}),
  }

  return { api: api as unknown as Api & typeof api, watches }
}

async function watched(watches: Map<string, Watch>, taskId: string) {
  await waitFor(() => expect(watches.has(taskId)).toBe(true))

  return watches.get(taskId)!
}

describe('useRender', () => {
  it('continues to render after the plan task completes', async () => {
    const { api, watches } = fakeApi()
    const { result } = renderHook(() => useRender({ api }))

    act(() => void result.current.start(INPUT))
    const plan = await watched(watches, 'plan-1')
    act(() =>
      plan.finish({
        status: 'completed',
        output: { plan: PLAN, cameras: [null, 'uploads/b.mp4', 'uploads/c.mp4'] },
      }),
    )

    await waitFor(() =>
      expect(api.startRender).toHaveBeenCalledWith({
        plan: PLAN,
        glow_intensity: 0.3,
        dissolve_duration: 0.2,
      }),
    )
    await waitFor(() => expect(result.current.progress.segmentCount).toBe(2))

    const render = await watched(watches, 'render-1')
    act(() => render.finish({ status: 'completed', output: { url: '/output/a.mp4' } }))

    await waitFor(() => expect(result.current.view.kind).toBe('done'))
  })

  it('shows waiting while the plan task is interrupted', async () => {
    const { api, watches } = fakeApi()
    const { result } = renderHook(() => useRender({ api }))

    act(() => void result.current.start(INPUT))
    const plan = await watched(watches, 'plan-1')
    act(() => plan.onState?.({ task_id: 'plan-1', status: 'interrupted' }))

    expect(result.current.view.kind).toBe('waiting')
  })

  it('does not start rendering after cancelling the plan task', async () => {
    const { api, watches } = fakeApi()
    const { result } = renderHook(() => useRender({ api }))

    act(() => void result.current.start(INPUT))
    const plan = await watched(watches, 'plan-1')
    await act(() => result.current.cancel())
    act(() => plan.finish({ status: 'cancelled' }))

    await waitFor(() => expect(result.current.view.kind).toBe('cancelled'))
    expect(api.cancelTask).toHaveBeenCalledWith('plan-1')
    expect(api.startRender).not.toHaveBeenCalled()
  })

  it('reattaches to the render task with the stored plan', async () => {
    const { api, watches } = fakeApi()
    localStorage.setItem(
      RENDER_TASK_STORAGE_KEY,
      JSON.stringify({ stage: 'render', taskId: 'render-1', glowIntensity: 0, plan: PLAN }),
    )
    const { result } = renderHook(() => useRender({ api }))

    act(() => void result.current.reattach())
    await watched(watches, 'render-1')

    expect(result.current.progress.segmentCount).toBe(2)
    expect(result.current.progress.reattached).toBe(true)
    expect(api.startPlan).not.toHaveBeenCalled()
  })

  it('records job events into progress', async () => {
    const { api, watches } = fakeApi()
    const { result } = renderHook(() => useRender({ api }))

    act(() => void result.current.start(INPUT))
    const plan = await watched(watches, 'plan-1')
    act(() =>
      plan.onJobEvent?.({
        task_id: 'plan-1',
        workflow_id: 'detect-cut-plan',
        job_id: 'track-beats',
        event: 'started',
      }),
    )

    expect(result.current.progress.lines).toEqual([
      {
        key: 'detect-cut-plan/track-beats',
        label: '박자 찾기',
        status: 'running',
        startedAt: expect.any(Number),
      },
    ])
  })
})
