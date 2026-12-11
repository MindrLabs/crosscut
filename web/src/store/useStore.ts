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
import { FOCUS_MODES, uploadedPaths, type FocusImage, type FocusMode } from '../lib/focus.ts'
import { readStorage, writeStorage } from '../lib/storage.ts'

export const STATE_STORAGE_KEY = 'crosscut/state'

const LINK_PATTERN = /^https?:\/\/\S+$/i
const CAMERA_ID_PATTERN = /^c(\d+)$/
const FOCUS_IMAGE_ID_PATTERN = /^f(\d+)$/
const LINK_DEBOUNCE_MILLISECONDS = 500

export const NOTICE_MESSAGES = {
  invalidLink: 'http:// 나 https:// 로 시작하는 링크를 넣어 주세요.',
  link: (label: string) =>
    `${label}의 링크 정보를 읽지 못했어요. 로그인이 필요한 사이트면 영상을 만들 때 로그인 창이 열려요.`,
  file: (label: string) => `${label}의 영상 파일을 읽지 못했어요. 영상 파일인지 확인해 주세요.`,
  pending: '원본을 읽는 중이에요. 끝나면 영상 만들기를 다시 눌러 주세요.',
  tooFew: '원본이 있는 카메라가 두 대 이상 있어야 해요.',
  focusFile: (name: string) => `${name}을 올리지 못했어요. 이미지 파일인지 확인해 주세요.`,
  focusPending: '얼굴 사진을 올리는 중이에요. 끝나면 영상 만들기를 다시 눌러 주세요.',
  focusEmpty: '따라갈 사람의 얼굴 사진을 한 장 이상 올려 주세요.',
} as const

export type Selection = { kind: 'camera'; id: string } | { kind: 'focus' }

export interface PersistedState {
  ratio: Ratio
  cutSpeed: CutSpeed
  glowLevel: GlowLevel
  cameras: Camera[]
  nextId: number
  focusMode: FocusMode
  focusImages: FocusImage[]
}

export interface AppState extends PersistedState {
  selection: Selection | null
  pendingIds: string[]
  notice: string | null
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

function initialCameras(): { cameras: Camera[]; nextId: number } {
  const cameras = Array.from({ length: MINIMUM_CAMERA_COUNT }, (_unused, index) =>
    createCamera(`c${index + 1}`),
  )

  return { cameras, nextId: cameras.length + 1 }
}

function highestNumber(ids: readonly string[], pattern: RegExp): number {
  return Math.max(0, ...ids.map((id) => Number(pattern.exec(id)?.[1] ?? 0)))
}

function loadFocusImages(value: unknown): FocusImage[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((image: Partial<FocusImage>) =>
    typeof image?.id === 'string' && typeof image.path === 'string' && image.path
      ? [{ id: image.id, name: String(image.name ?? ''), path: image.path, previewUrl: null }]
      : [],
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
    }
  } catch {
    return null
  }
}

function persistedFocusImages(images: readonly FocusImage[]): FocusImage[] {
  return images.flatMap((image) => (image.path ? [{ ...image, previewUrl: null }] : []))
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
  const persisted = loadState()
  const initial = persisted ?? {
    ratio: RATIOS[0],
    cutSpeed: DEFAULT_CUT_SPEED,
    glowLevel: DEFAULT_GLOW,
    ...initialCameras(),
    focusMode: FOCUS_MODES[0],
    focusImages: [],
  }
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

    function cameraSelection(id: string | undefined): Selection | null {
      return id ? { kind: 'camera', id } : null
    }

    return {
      ...initial,
      selection: cameraSelection(initial.cameras[0]?.id),
      pendingIds: [],
      notice: null,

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
          if (isCurrent(id, token)) setPending(id, false)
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
      current.focusImages === previous.focusImages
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
      }),
    )
  })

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
