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
    uploadFile: vi.fn(),
  })

  render(
    <StoreContext.Provider value={store}>
      <RenderPanel render={running(progress)} />
    </StoreContext.Provider>,
  )
}

describe('RenderPanel', () => {
  it('lists progress lines while running', () => {
    show({
      ...emptyProgress(),
      lines: [
        { key: 'detect-cut-plan/track-beats', label: '박자 찾기', status: 'done', elapsed: 8.2 },
      ],
    })

    expect(screen.getByText('박자 찾기')).toBeInTheDocument()
    expect(screen.getByText('8초')).toBeInTheDocument()
  })

  it('shows the failed stage error', () => {
    show({
      ...emptyProgress(),
      lines: [
        {
          key: 'render-cut-edit/render-segments',
          label: '컷 렌더',
          status: 'failed',
          error: 'boom',
        },
      ],
    })

    expect(screen.getByText('boom')).toBeInTheDocument()
  })

  it('draws one timeline cell per segment and fills rendered ones', () => {
    show({
      ...emptyProgress(),
      segments: [
        { cameraNumber: '1', duration: 2 },
        { cameraNumber: '2', duration: 1 },
        { cameraNumber: '1', duration: 3 },
      ],
      renderedCount: 1,
    })

    const cells = screen.getAllByRole('listitem', { name: /카메라/ })

    expect(cells).toHaveLength(3)
    expect(cells.filter((cell) => cell.dataset.rendered === 'true')).toHaveLength(1)
  })

  it('leaves the camera number out of a narrow cell', () => {
    show({
      ...emptyProgress(),
      segments: [
        { cameraNumber: '1', duration: 99 },
        { cameraNumber: '2', duration: 1 },
      ],
    })

    const [wide, narrow] = screen.getAllByRole('listitem', { name: /카메라/ })

    expect(wide).toHaveTextContent('1')
    expect(narrow).toBeEmptyDOMElement()
  })

  it('says earlier stages are missing after reattaching', () => {
    show(emptyProgress(true))

    expect(screen.getByText('앞 단계 기록은 새로고침해서 보이지 않아요.')).toBeInTheDocument()
  })
})
