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
  return events.reduce(
    (progress, current, index) => applyJobEvent(progress, current, index * 1000),
    emptyProgress(),
  )
}

describe('applyJobEvent', () => {
  it('adds a line when a listed job starts', () => {
    const next = apply(event('render-cut-edit', 'lay-soundtrack', 'started'))

    expect(next.lines).toEqual([
      {
        key: 'render-cut-edit/lay-soundtrack',
        label: '소리 입히기',
        status: 'running',
        startedAt: 0,
      },
    ])
  })

  it('marks the line done', () => {
    const next = apply(
      event('detect-cut-plan', 'track-beats', 'started'),
      event('detect-cut-plan', 'track-beats', 'completed'),
    )

    expect(next.lines).toEqual([
      {
        key: 'detect-cut-plan/track-beats',
        label: '박자 찾기',
        status: 'done',
        startedAt: 0,
        endedAt: 1000,
      },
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
      event('plan-crosscut', 'prepare-cameras', 'started'),
      event('plan-crosscut', 'prepare-cameras', 'started'),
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
  it('counts the planned cuts', () => {
    const next = withPlan(emptyProgress(), {
      segments: [
        { source_index: 0, start_time: 1, end_time: 3 },
        { source_index: 2, start_time: 3, end_time: 4.5 },
      ],
    })

    expect(next.segmentCount).toBe(2)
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
      startedAt: 0,
    }

    expect(progressLabel(progress, line)).toBe('컷 렌더 12/40')
  })
})
