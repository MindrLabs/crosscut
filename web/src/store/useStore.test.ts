import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { STATE_STORAGE_KEY, NOTICE_MESSAGES, createAppStore } from './useStore.ts'

function fakeApi() {
  return {
    linkDefaults: vi.fn(async () => ({
      label: 'Fancam',
      thumbnail: { url: '/.output/thumb.webp' },
    })),
    fileDefaults: vi.fn(async () => ({
      path: 'uploads/run.mp4',
      thumbnail: { url: '/.output/frame.webp' },
    })),
    uploadFile: vi.fn(async () => 'uploads/upload.jpg'),
  }
}

async function readyStore(api = fakeApi()) {
  const store = createAppStore(api)

  store.getState().setLink('c1', 'https://example.com/a')
  await store.getState().setFile('c2', new File(['x'], 'b.mp4'))
  await vi.runAllTimersAsync()

  return store
}

describe('createAppStore', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('starts with two cameras and the first one selected', () => {
    const state = createAppStore(fakeApi()).getState()

    expect(state.cameras.map((camera) => camera.id)).toEqual(['c1', 'c2'])
    expect(state.selection).toEqual({ kind: 'camera', id: 'c1' })
    expect(state.focusMode).toBe('auto')
  })

  it('selects the focus panel and keeps it when a camera is removed', () => {
    const store = createAppStore(fakeApi())

    store.getState().addCamera()
    store.getState().selectFocus()
    store.getState().removeCamera('c3')

    expect(store.getState().selection).toEqual({ kind: 'focus' })

    store.getState().selectCamera('c2')

    expect(store.getState().selection).toEqual({ kind: 'camera', id: 'c2' })
  })

  it('toggles the focus mode and remembers it', () => {
    const store = createAppStore(fakeApi())

    store.getState().setFocusMode('focus')

    expect(store.getState().focusMode).toBe('focus')
    expect(createAppStore(fakeApi()).getState().focusMode).toBe('focus')

    store.getState().setFocusMode('auto')

    expect(store.getState().focusMode).toBe('auto')
  })

  it('resolves a link after the debounce and keeps the latest answer', async () => {
    const api = fakeApi()
    const store = createAppStore(api)

    store.getState().setLink('c1', 'https://example.com/a')
    store.getState().setLink('c1', 'https://example.com/b')
    await vi.runAllTimersAsync()

    expect(api.linkDefaults).toHaveBeenCalledTimes(1)
    expect(api.linkDefaults).toHaveBeenCalledWith('https://example.com/b')
    expect(store.getState().cameras[0]).toMatchObject({
      source: { kind: 'link', url: 'https://example.com/b' },
      defaultLabel: 'Fancam',
      thumbnailUrl: '/.output/thumb.webp',
    })
    expect(store.getState().pendingIds).toEqual([])
  })

  it('rejects text that is not a link', async () => {
    const api = fakeApi()
    const store = createAppStore(api)

    store.getState().setLink('c1', 'not a link')

    expect(store.getState().notice).toBeNull()

    await vi.runAllTimersAsync()

    expect(store.getState().notice).toBe(NOTICE_MESSAGES.invalidLink)
    expect(api.linkDefaults).not.toHaveBeenCalled()

    store.getState().setLink('c2', 'https://example.com/b')
    await vi.runAllTimersAsync()

    expect(store.getState().prepareRender()).toBeNull()
    expect(store.getState().notice).toBe(NOTICE_MESSAGES.invalidLink)
  })

  it('stores an uploaded file as the camera source', async () => {
    const store = createAppStore(fakeApi())

    await store.getState().setFile('c2', new File(['x'], 'side view.mp4'))

    expect(store.getState().cameras[1]).toMatchObject({
      source: { kind: 'file', name: 'side view.mp4', path: 'uploads/run.mp4' },
      defaultLabel: 'side view',
      thumbnailUrl: '/.output/frame.webp',
    })
  })

  it('builds the render input only from cameras with a source', async () => {
    const store = createAppStore(fakeApi())

    expect(store.getState().prepareRender()).toBeNull()
    expect(store.getState().notice).toBe(NOTICE_MESSAGES.tooFew)

    store.getState().setLink('c1', 'https://example.com/a')
    await store.getState().setFile('c2', new File(['x'], 'b.mp4'))
    store.getState().addCamera()
    store.getState().setRatio('9:16')

    expect(store.getState().prepareRender()).toBeNull()
    expect(store.getState().notice).toBe(NOTICE_MESSAGES.pending)

    await vi.runAllTimersAsync()

    expect(store.getState().prepareRender()).toEqual({
      width: 720,
      height: 1280,
      cameras: [
        { url: 'https://example.com/a', path: null },
        { url: null, path: 'uploads/run.mp4' },
      ],
      min_bars: 2,
      max_bars: 4,
      glow_intensity: 0,
    })
  })

  describe('glow', () => {
    it('starts with the glow off', () => {
      expect(createAppStore(fakeApi()).getState().glowLevel).toBe(0)
    })

    it('sends and remembers the glow level', async () => {
      const store = await readyStore()

      store.getState().setGlowLevel(0.6)

      expect(store.getState().prepareRender()).toMatchObject({ glow_intensity: 0.6 })
      expect(JSON.parse(localStorage.getItem(STATE_STORAGE_KEY) ?? '{}').glowLevel).toBe(0.6)
      expect(createAppStore(fakeApi()).getState().glowLevel).toBe(0.6)
    })

    it('falls back to off when the saved level is unknown', () => {
      createAppStore(fakeApi()).getState().setGlowLevel(1)

      const saved = JSON.parse(localStorage.getItem(STATE_STORAGE_KEY) ?? '{}')

      localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify({ ...saved, glowLevel: 0.9 }))

      expect(createAppStore(fakeApi()).getState().glowLevel).toBe(0)
    })
  })

  describe('cut speed', () => {
    it('starts at the normal speed', () => {
      expect(createAppStore(fakeApi()).getState().cutSpeed).toBe('normal')
    })

    it('sends the bar range of the chosen speed', async () => {
      const store = await readyStore()

      store.getState().setCutSpeed('fast')

      expect(store.getState().prepareRender()).toMatchObject({ min_bars: 1, max_bars: 2 })

      store.getState().setCutSpeed('slow')

      expect(store.getState().prepareRender()).toMatchObject({ min_bars: 4, max_bars: 8 })
    })

    it('restores the saved speed', () => {
      createAppStore(fakeApi()).getState().setCutSpeed('slow')

      expect(createAppStore(fakeApi()).getState().cutSpeed).toBe('slow')
    })

    it('falls back to normal when the saved speed is unknown', () => {
      createAppStore(fakeApi()).getState().setCutSpeed('fast')

      const saved = JSON.parse(localStorage.getItem(STATE_STORAGE_KEY) ?? '{}')

      localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify({ ...saved, cutSpeed: 'warp' }))

      expect(createAppStore(fakeApi()).getState().cutSpeed).toBe('normal')
    })
  })

  describe('focus images', () => {
    beforeEach(() => {
      Object.assign(URL, {
        createObjectURL: vi.fn((file: File) => `blob:${file.name}`),
        revokeObjectURL: vi.fn(),
      })
    })

    it('sends focus_images only in focus mode with uploaded photos', async () => {
      const api = fakeApi()
      const store = await readyStore(api)

      api.uploadFile.mockResolvedValueOnce('uploads/face.jpg')
      await store.getState().addFocusImages([new File(['x'], 'face.jpg')])

      expect(store.getState().focusImages).toEqual([
        { id: 'f1', name: 'face.jpg', path: 'uploads/face.jpg', previewUrl: 'blob:face.jpg' },
      ])
      expect(store.getState().prepareRender()).not.toHaveProperty('focus_images')

      store.getState().setFocusMode('focus')

      expect(store.getState().prepareRender()).toMatchObject({
        focus_images: ['uploads/face.jpg'],
      })

      const restored = createAppStore(fakeApi()).getState()

      expect(restored.focusImages).toEqual([
        { id: 'f1', name: 'face.jpg', path: 'uploads/face.jpg', previewUrl: null },
      ])
    })

    it('asks for a photo before following one person', async () => {
      const store = await readyStore()

      store.getState().setFocusMode('focus')

      expect(store.getState().prepareRender()).toBeNull()
      expect(store.getState().notice).toBe(NOTICE_MESSAGES.focusEmpty)

      await store.getState().addFocusImages([new File(['x'], 'face.jpg')])
      store.getState().removeFocusImage('f1')

      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:face.jpg')
      expect(store.getState().prepareRender()).toBeNull()
      expect(store.getState().notice).toBe(NOTICE_MESSAGES.focusEmpty)
    })
  })

  it('restores saved cameras and keeps new ids unique', () => {
    createAppStore(fakeApi()).getState().addCamera()

    expect(localStorage.getItem(STATE_STORAGE_KEY)).not.toBeNull()

    const restored = createAppStore(fakeApi())

    restored.getState().addCamera()

    expect(restored.getState().cameras.map((camera) => camera.id)).toEqual(['c1', 'c2', 'c3', 'c4'])
  })
})
