import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { RenderControls } from './App.tsx'
import type { RenderController } from './features/useRender.ts'
import { emptyProgress } from './lib/progress.ts'
import { StoreContext, createAppStore } from './store/useStore.ts'

function fakeApi() {
  return {
    linkDefaults: vi.fn(async () => ({ label: 'Fancam', thumbnail: null })),
    fileDefaults: vi.fn(async () => ({ path: 'uploads/run.mp4', thumbnail: null })),
    uploadFile: vi.fn(async () => 'uploads/upload.jpg'),
  }
}

function idleRender(): RenderController {
  return {
    view: { kind: 'hidden' },
    progress: emptyProgress(),
    start: vi.fn(async () => {}),
    reattach: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
    cancel: vi.fn(async () => {}),
    close: vi.fn(),
  }
}

describe('RenderControls', () => {
  it('offers four glow levels and stores the chosen one as a number', () => {
    const store = createAppStore(fakeApi())
    const setGlowLevel = vi.fn(store.getState().setGlowLevel)

    store.setState({ setGlowLevel })
    render(
      <StoreContext.Provider value={store}>
        <RenderControls render={idleRender()} />
      </StoreContext.Provider>,
    )

    const group = screen.getByRole('radiogroup', { name: '발광' })
    const options = within(group).getAllByRole('radio')

    expect(options.map((option) => option.closest('label')?.textContent)).toEqual([
      '끔',
      '약하게',
      '보통',
      '강하게',
    ])
    expect(within(group).getByRole('radio', { name: '끔' })).toBeChecked()

    fireEvent.click(within(group).getByRole('radio', { name: '보통' }))

    expect(setGlowLevel).toHaveBeenCalledWith(0.6)
    expect(store.getState().glowLevel).toBe(0.6)
    expect(within(group).getByRole('radio', { name: '보통' })).toBeChecked()
  })
})
