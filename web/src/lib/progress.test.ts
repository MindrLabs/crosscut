import { describe, expect, it } from 'vitest'

import { applyJobEvent, emptyProgress, progressLabel, withPlan } from './progress.ts'
import type { JobEvent } from './websocket-client.ts'

function event(
  workflowId: string,
  jobId: string,
  kind: JobEvent['event'],
  extra: Partial<JobEvent> = {},
): JobEvent {
  return { task_id: 'task-1', workflow_id: workflowId, job_id: jobId, event: kind, ...extra }
}

function apply(...events: JobEvent[]) {
  return events.reduce(applyJobEvent, emptyProgress())
}

describe('applyJobEvent', () => {
  it('adds a line when a listed job starts', () => {
    const next = apply(event('render-cut-edit', 'publish', 'started'))

    expect(next.lines).toEqual([
      { key: 'render-cut-edit/publish', label: '저장', status: 'running' },
    ])
  })

  it('marks the line done with its elapsed seconds', () => {
    const next = apply(
      event('detect-cut-plan', 'track-beats', 'started'),
      event('detect-cut-plan', 'track-beats', 'completed', { elapsed: 8.2 }),
    )

    expect(next.lines).toEqual([
      { key: 'detect-cut-plan/track-beats', label: '박자 찾기', status: 'done', elapsed: 8.2 },
    ])
  })

  it('marks the line failed with the server error', () => {
    const next = apply(
      event('render-cut-edit', 'render-segments', 'started'),
      event('render-cut-edit', 'render-segments', 'failed', { error: 'boom' }),
    )

    expect(next.lines[0]).toMatchObject({ status: 'failed', error: 'boom' })
  })

  it('ignores jobs that are not listed', () => {
    expect(apply(event('render-segment', 'plan-zoom', 'started')).lines).toEqual([])
  })

  it('does not duplicate a line for a repeated start', () => {
    const next = apply(
      event('plan-crosscut', 'resolve-cameras', 'started'),
      event('plan-crosscut', 'resolve-cameras', 'started'),
    )

    expect(next.lines).toHaveLength(1)
    expect(next.lines[0].status).toBe('running')
  })

  it('counts rendered cuts from encode-segment completions', () => {
    const next = apply(
      event('render-segment', 'encode-segment', 'completed'),
      event('render-segment', 'encode-segment', 'completed'),
    )

    expect(next.renderedCount).toBe(2)
  })
})

describe('withPlan', () => {
  it('builds timeline segments from the plan', () => {
    const next = withPlan(emptyProgress(), {
      segments: [
        { source_index: 0, start_time: 1, end_time: 3 },
        { source_index: 2, start_time: 3, end_time: 4.5 },
      ],
    })

    expect(next.segments).toEqual([
      { cameraNumber: '1', duration: 2 },
      { cameraNumber: '3', duration: 1.5 },
    ])
  })

  it('numbers segments by the editor camera when a camera failed', () => {
    const next = withPlan(
      emptyProgress(),
      {
        segments: [
          { source_index: 0, start_time: 0, end_time: 1 },
          { source_index: 1, start_time: 1, end_time: 2 },
        ],
      },
      ['uploads/a.mp4', null, 'uploads/c.mp4'],
    )

    expect(next.segments.map((segment) => segment.cameraNumber)).toEqual(['1', '3'])
  })
})

describe('progressLabel', () => {
  it('labels the render line with rendered and total cuts', () => {
    const segments = Array.from({ length: 40 }, (_, index) => ({
      source_index: 0,
      start_time: index,
      end_time: index + 1,
    }))
    const progress = {
      ...withPlan(emptyProgress(), { segments }),
      renderedCount: 12,
    }
    const line = {
      key: 'render-cut-edit/render-segments',
      label: '컷 렌더',
      status: 'running' as const,
    }

    expect(progressLabel(progress, line)).toBe('컷 렌더 12/40')
  })
})
