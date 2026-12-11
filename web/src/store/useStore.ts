import { createContext, useContext } from 'react'
import { createStore, useStore as useBoundStore, type StoreApi } from 'zustand'

import { fileStem, type Api, type Thumbnail } from '../lib/api.ts'
import {
  MINIMUM_CAMERA_COUNT,
  RATIOS,
  createCamera,
  displayLabel,
  renderInput,
  type Camera,
  type Ratio,
  type RenderInput,
  type Source,
} from '../lib/camera.ts'
import {
  CUT_SPEEDS,
  DEFAULT_CUT_SPEED,
  DEFAULT_GLOW,
  GLOW_LEVELS,
  type CutSpeed,
  type GlowLevel,
} from '../lib/cut.ts'
import { readFileStorage, writeFileStorage } from '../lib/file-storage.ts'
import { FOCUS_MODES, uploadedPaths, type FocusImage, type FocusMode } from '../lib/focus.ts'
import { messages } from '../lib/i18n.ts'
import { readStorage, writeStorage } from '../lib/storage.ts'
import { claimInterruptedWork } from '../lib/work-lock.ts'

export const STATE_STORAGE_KEY = 'crosscut/state'

const LINK_PATTERN = /^https?:\/\/\S+$/i
const CAMERA_ID_PATTERN = /^c(\d+)$/
const FOCUS_IMAGE_ID_PATTERN = /^f(\d+)$/
const LINK_DEBOUNCE_MILLISECONDS = 500

export const NOTICE_MESSAGES = messages.notice

export type Selection = { kind: 'camera'; id: string } | { kind: 'focus' }

export interface PersistedState {
  ratio: Ratio
  cutSpeed: CutSpeed
  glowLevel: GlowLevel
  cameras: Camera[]
  nextId: number
  focusMode: FocusMode
  focusImages: FocusImage[]
  selection: Selection | null
  pendingIds: string[]
  notice: string | null
}

export interface AppState extends PersistedState {
  resumeInterruptedWork: () => Promise<void>
  addCamera: () => void
  removeCamera: (id: string) => void
  selectCamera: (id: string) => void
  selectFocus: () => void
  setFocusMode: (mode: FocusMode) => void
  addFocusImages: (files: readonly File[]) => Promise<void>
  removeFocusImage: (id: string) => void
  setRatio: (ratio: Ratio) => void
  setCutSpeed: (cutSpeed: CutSpeed) => void
  setGlowLevel: (level: GlowLevel) => void
  setLabel: (id: string, label: string) => void
  setLink: (id: string, url: string) => void
  setFile: (id: string, file: File) => Promise<void>
  prepareRender: () => RenderInput | null
}

export type AppStore = StoreApi<AppState>

function thumbnailUrlOf(thumbnail: Thumbnail | null | undefined): string | null {
  return thumbnail?.url ?? null
}

function cameraFileKey(id: string): string {
  return `camera/${id}`
}

function focusFileKey(id: string): string {
  return `focus/${id}`
}

function cameraSelection(id: string | undefined): Selection | null {
  return id ? { kind: 'camera', id } : null
}

function initialCameras(): { cameras: Camera[]; nextId: number } {
  const cameras = Array.from({ length: MINIMUM_CAMERA_COUNT }, (_unused, index) =>
    createCamera(`c${index + 1}`),
  )

  return { cameras, nextId: cameras.length + 1 }
}

function initialState(): PersistedState {
  const { cameras, nextId } = initialCameras()

  return {
    ratio: RATIOS[0],
    cutSpeed: DEFAULT_CUT_SPEED,
    glowLevel: DEFAULT_GLOW,
    cameras,
    nextId,
    focusMode: FOCUS_MODES[0],
    focusImages: [],
    selection: cameraSelection(cameras[0]?.id),
    pendingIds: [],
    notice: null,
  }
}

function highestNumber(ids: readonly string[], pattern: RegExp): number {
  return Math.max(0, ...ids.map((id) => Number(pattern.exec(id)?.[1] ?? 0)))
}

function loadFocusImages(value: unknown): FocusImage[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((image: Partial<FocusImage>) =>
    typeof image?.id === 'string'
      ? [
          {
            id: image.id,
            name: String(image.name ?? ''),
            path: typeof image.path === 'string' && image.path ? image.path : null,
            previewUrl: null,
          },
        ]
      : [],
  )
}

function loadSelection(value: unknown, cameras: readonly Camera[]): Selection | null {
  const selection = value as Partial<{ kind: string; id: string }> | null

  if (selection?.kind === 'focus') return { kind: 'focus' }

  const known = cameras.some((camera) => camera.id === selection?.id)

  return cameraSelection(selection?.kind === 'camera' && known ? selection.id : cameras[0]?.id)
}

function loadPendingIds(value: unknown, cameras: readonly Camera[]): string[] {
  if (!Array.isArray(value)) return []

  return value.filter(
    (id): id is string => typeof id === 'string' && cameras.some((camera) => camera.id === id),
  )
}

export function loadState(): PersistedState | null {
  const raw = readStorage('localStorage', STATE_STORAGE_KEY)

  if (!raw) return null

  try {
    const parsed = JSON.parse(raw) as Partial<PersistedState>

    if (!Array.isArray(parsed.cameras) || !parsed.cameras.length) return null

    const highest = highestNumber(
      parsed.cameras.map((camera) => camera.id),
      CAMERA_ID_PATTERN,
    )

    return {
      ratio: RATIOS.includes(parsed.ratio as Ratio) ? (parsed.ratio as Ratio) : RATIOS[0],
      cutSpeed: CUT_SPEEDS.includes(parsed.cutSpeed as CutSpeed)
        ? (parsed.cutSpeed as CutSpeed)
        : DEFAULT_CUT_SPEED,
      glowLevel: GLOW_LEVELS.includes(parsed.glowLevel as GlowLevel)
        ? (parsed.glowLevel as GlowLevel)
        : DEFAULT_GLOW,
      cameras: parsed.cameras,
      nextId: Math.max(Number(parsed.nextId) || 0, highest + 1),
      focusMode: FOCUS_MODES.includes(parsed.focusMode as FocusMode)
        ? (parsed.focusMode as FocusMode)
        : FOCUS_MODES[0],
      focusImages: loadFocusImages(parsed.focusImages),
      selection: loadSelection(parsed.selection, parsed.cameras),
      pendingIds: loadPendingIds(parsed.pendingIds, parsed.cameras),
      notice: typeof parsed.notice === 'string' ? parsed.notice : null,
    }
  } catch {
    return null
  }
}

function persistedFocusImages(images: readonly FocusImage[]): FocusImage[] {
  return images.map((image) => ({ ...image, previewUrl: null }))
}

function replaceById<Item extends { id: string }>(
  items: readonly Item[],
  id: string,
  change: Partial<Item>,
): Item[] {
  return items.map((item) => (item.id === id ? { ...item, ...change } : item))
}

export function createAppStore(
  api: Pick<Api, 'linkDefaults' | 'fileDefaults' | 'uploadFile'>,
): AppStore {
  const initial = loadState() ?? initialState()
  const linkTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const tokens = new Map<string, number>()
  let nextFocusImageId =
    highestNumber(
      initial.focusImages.map((image) => image.id),
      FOCUS_IMAGE_ID_PATTERN,
    ) + 1

  const store = createStore<AppState>()((set, get) => {
    function updateCamera(id: string, change: Partial<Camera>) {
      set({ cameras: replaceById(get().cameras, id, change) })
    }

    function setPending(id: string, pending: boolean) {
      const others = get().pendingIds.filter((pendingId) => pendingId !== id)

      set({ pendingIds: pending ? [...others, id] : others })
    }

    function beginResolve(id: string): number {
      clearTimeout(linkTimers.get(id))
      linkTimers.delete(id)

      const token = (tokens.get(id) ?? 0) + 1

      tokens.set(id, token)

      return token
    }

    function isCurrent(id: string, token: number): boolean {
      return tokens.get(id) === token && get().cameras.some((camera) => camera.id === id)
    }

    function labelOf(id: string): string {
      const cameras = get().cameras
      const index = cameras.findIndex((camera) => camera.id === id)

      return displayLabel(cameras[index], index)
    }

    async function resolveLink(id: string, url: string, token: number) {
      try {
        const defaults = await api.linkDefaults(url)

        if (!isCurrent(id, token)) return

        updateCamera(id, {
          defaultLabel: defaults.label ?? null,
          thumbnailUrl: thumbnailUrlOf(defaults.thumbnail),
        })
      } catch {
        if (isCurrent(id, token)) set({ notice: NOTICE_MESSAGES.link(labelOf(id)) })
      } finally {
        if (isCurrent(id, token)) setPending(id, false)
      }
    }

    function updateFocusImage(id: string, change: Partial<FocusImage>) {
      set({ focusImages: replaceById(get().focusImages, id, change) })
    }

    function removeFocusImage(id: string) {
      const image = get().focusImages.find((candidate) => candidate.id === id)

      if (!image) return

      if (image.previewUrl) URL.revokeObjectURL(image.previewUrl)

      void writeFileStorage(focusFileKey(id), null)
      set({ focusImages: get().focusImages.filter((candidate) => candidate.id !== id) })
    }

    async function uploadFocusImage(id: string, file: File) {
      try {
        updateFocusImage(id, { path: await api.uploadFile(file) })
      } catch {
        if (!get().focusImages.some((image) => image.id === id)) return

        removeFocusImage(id)
        set({ notice: NOTICE_MESSAGES.focusFile(file.name) })
      }
    }

    async function resumeCamera(id: string) {
      const camera = get().cameras.find((candidate) => candidate.id === id)

      if (camera?.source?.kind === 'link') {
        await resolveLink(id, camera.source.url, beginResolve(id))
        return
      }

      const token = beginResolve(id)
      const file = await readFileStorage(cameraFileKey(id))

      if (!isCurrent(id, token)) return

      if (file) {
        await get().setFile(id, file)
        return
      }

      setPending(id, false)
      set({ notice: NOTICE_MESSAGES.file(labelOf(id)) })
    }

    async function resumeFocusImage(image: FocusImage) {
      const file = await readFileStorage(focusFileKey(image.id))

      if (!get().focusImages.some((candidate) => candidate.id === image.id)) return

      if (!file) {
        if (image.path) return

        removeFocusImage(image.id)
        set({ notice: NOTICE_MESSAGES.focusFile(image.name) })
        return
      }

      updateFocusImage(image.id, { previewUrl: URL.createObjectURL(file) })

      if (!image.path) await uploadFocusImage(image.id, file)
    }

    return {
      ...initial,

      resumeInterruptedWork: async () => {
        const { pendingIds, focusImages } = get()

        if (!(await claimInterruptedWork())) return

        await Promise.all([...pendingIds.map(resumeCamera), ...focusImages.map(resumeFocusImage)])
      },

      addCamera: () => {
        const { cameras, nextId } = get()
        const camera = createCamera(`c${nextId}`)

        set({
          cameras: [...cameras, camera],
          nextId: nextId + 1,
          selection: cameraSelection(camera.id),
        })
      },

      removeCamera: (id) => {
        beginResolve(id)
        setPending(id, false)
        void writeFileStorage(cameraFileKey(id), null)

        const { selection } = get()
        const cameras = get().cameras.filter((camera) => camera.id !== id)
        const removed = selection?.kind === 'camera' && selection.id === id

        set({ cameras, selection: removed ? cameraSelection(cameras[0]?.id) : selection })
      },

      selectCamera: (id) => set({ selection: cameraSelection(id) }),

      selectFocus: () => set({ selection: { kind: 'focus' } }),

      setFocusMode: (focusMode) => set({ focusMode }),

      addFocusImages: async (files) => {
        const added = files.map((file) => ({
          file,
          image: {
            id: `f${nextFocusImageId++}`,
            name: file.name,
            path: null,
            previewUrl: URL.createObjectURL(file),
          },
        }))

        added.forEach(({ file, image }) => void writeFileStorage(focusFileKey(image.id), file))
        set({
          focusImages: [...get().focusImages, ...added.map(({ image }) => image)],
          notice: null,
        })

        await Promise.all(added.map(({ file, image }) => uploadFocusImage(image.id, file)))
      },

      removeFocusImage,

      setRatio: (ratio) => set({ ratio }),

      setCutSpeed: (cutSpeed) => set({ cutSpeed }),

      setGlowLevel: (glowLevel) => set({ glowLevel }),

      setLabel: (id, label) => updateCamera(id, { label }),

      setLink: (id, url) => {
        const token = beginResolve(id)
        const trimmed = url.trim()
        const source: Source | null = trimmed ? { kind: 'link', url: trimmed } : null

        void writeFileStorage(cameraFileKey(id), null)
        updateCamera(id, { source, defaultLabel: null, thumbnailUrl: null })

        if (!trimmed) {
          setPending(id, false)
          return
        }

        if (!LINK_PATTERN.test(trimmed)) {
          setPending(id, false)
          linkTimers.set(
            id,
            setTimeout(() => {
              linkTimers.delete(id)

              if (isCurrent(id, token)) set({ notice: NOTICE_MESSAGES.invalidLink })
            }, LINK_DEBOUNCE_MILLISECONDS),
          )
          return
        }

        set({ notice: null })
        setPending(id, true)
        linkTimers.set(
          id,
          setTimeout(() => {
            linkTimers.delete(id)
            void resolveLink(id, trimmed, token)
          }, LINK_DEBOUNCE_MILLISECONDS),
        )
      },

      setFile: async (id, file) => {
        const token = beginResolve(id)

        void writeFileStorage(cameraFileKey(id), file)
        updateCamera(id, { source: null, defaultLabel: null, thumbnailUrl: null })
        set({ notice: null })
        setPending(id, true)

        try {
          const defaults = await api.fileDefaults(file)

          if (!isCurrent(id, token)) return

          updateCamera(id, {
            source: { kind: 'file', name: file.name, path: defaults.path },
            defaultLabel: fileStem(file.name),
            thumbnailUrl: thumbnailUrlOf(defaults.thumbnail),
          })
        } catch {
          if (isCurrent(id, token)) set({ notice: NOTICE_MESSAGES.file(labelOf(id)) })
        } finally {
          if (isCurrent(id, token)) {
            setPending(id, false)
            void writeFileStorage(cameraFileKey(id), null)
          }
        }
      },

      prepareRender: () => {
        const { cameras, pendingIds, ratio, cutSpeed, glowLevel, focusMode, focusImages } = get()

        if (pendingIds.length) {
          set({ notice: NOTICE_MESSAGES.pending })
          return null
        }

        const invalid = cameras.some(
          (camera) => camera.source?.kind === 'link' && !LINK_PATTERN.test(camera.source.url),
        )

        if (invalid) {
          set({ notice: NOTICE_MESSAGES.invalidLink })
          return null
        }

        const ready = cameras.filter((camera) => camera.source)

        if (ready.length < MINIMUM_CAMERA_COUNT) {
          set({ notice: NOTICE_MESSAGES.tooFew })
          return null
        }

        const following = focusMode === 'focus'

        if (following && focusImages.some((image) => !image.path)) {
          set({ notice: NOTICE_MESSAGES.focusPending })
          return null
        }

        const focusPaths = following ? uploadedPaths(focusImages) : []

        if (following && !focusPaths.length) {
          set({ notice: NOTICE_MESSAGES.focusEmpty })
          return null
        }

        set({ notice: null })

        return renderInput(ready, ratio, cutSpeed, glowLevel, focusPaths)
      },
    }
  })

  store.subscribe((current, previous) => {
    if (
      current.ratio === previous.ratio &&
      current.cutSpeed === previous.cutSpeed &&
      current.glowLevel === previous.glowLevel &&
      current.cameras === previous.cameras &&
      current.nextId === previous.nextId &&
      current.focusMode === previous.focusMode &&
      current.focusImages === previous.focusImages &&
      current.selection === previous.selection &&
      current.pendingIds === previous.pendingIds &&
      current.notice === previous.notice
    ) {
      return
    }

    writeStorage(
      'localStorage',
      STATE_STORAGE_KEY,
      JSON.stringify({
        ratio: current.ratio,
        cutSpeed: current.cutSpeed,
        glowLevel: current.glowLevel,
        cameras: current.cameras,
        nextId: current.nextId,
        focusMode: current.focusMode,
        focusImages: persistedFocusImages(current.focusImages),
        selection: current.selection,
        pendingIds: current.pendingIds,
        notice: current.notice,
      }),
    )
  })

  void store.getState().resumeInterruptedWork()

  return store
}

export const StoreContext = createContext<AppStore | null>(null)

function useAppStoreApi(): AppStore {
  const store = useContext(StoreContext)

  if (!store) throw new Error('StoreContext is missing a store.')

  return store
}

export function useStore<T>(selector: (state: AppState) => T): T {
  return useBoundStore(useAppStoreApi(), selector)
}
