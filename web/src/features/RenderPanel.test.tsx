import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { emptyProgress, type RenderProgress } from '../lib/progress.ts'
import { StoreContext, createAppStore } from '../store/useStore.ts'
import { RenderPanel } from './RenderPanel.tsx'
import type { RenderController } from './useRender.ts'

function running(progress: RenderProgress): RenderController {
  return {
    view: { kind: 'running' },
    progress,
    start: vi.fn(async () => {}),
    reattach: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
    cancel: vi.fn(async () => {}),
    close: vi.fn(),
  }
}

function show(progress: RenderProgress) {
  const store = createAppStore({
    linkDefaults: vi.fn(),
    fileDefaults: vi.fn(),
  })

  render(
    <StoreContext.Provider value={store}>
      <RenderPanel render={running(progress)} />
    </StoreContext.Provider>,
  )
}

describe('RenderPanel', () => {
  it('animates dots only on the running line', () => {
    show({
      ...emptyProgress(),
      lines: [
        {
          key: 'detect-cut-plan/track-beats',
          label: '박자 찾기',
          status: 'done',
          startedAt: 0,
          endedAt: 65_000,
        },
        {
          key: 'render-cut-edit/render-segments',
          label: '컷 렌더',
          status: 'running',
          startedAt: Date.now(),
        },
      ],
    })

    const [done, running] = screen.getAllByRole('listitem')

    expect(done).toHaveTextContent('박자 찾기')
    expect(done.querySelector('.progress-log__dots')).toBeNull()
    expect(running.querySelector('.progress-log__dots')).not.toBeNull()
  })

  it('shows the failed stage error', () => {
    show({
      ...emptyProgress(),
      lines: [
        {
          key: 'render-cut-edit/render-segments',
          label: '컷 렌더',
          status: 'failed',
          startedAt: 0,
          endedAt: 1000,
          error: 'boom',
        },
      ],
    })

    expect(screen.getByText('boom')).toBeInTheDocument()
  })

  it('says earlier stages are missing after reattaching', () => {
    show(emptyProgress(true))

    expect(screen.getByText('앞 단계 기록은 새로고침해서 보이지 않아요.')).toBeInTheDocument()
  })
})
