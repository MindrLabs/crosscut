import { createContext, useContext } from 'react'
import { createStore, useStore as useBoundStore, type StoreApi } from 'zustand'

import { fileStem, type Api, type Thumbnail } from '../lib/api.ts'
import {
  DEFAULT_RESOLUTION,
  MINIMUM_CAMERA_COUNT,
  RATIOS,
  RESOLUTIONS,
  createCamera,
  displayLabel,
  renderInput,
  type Camera,
  type Ratio,
  type RenderInput,
  type Resolution,
  type Source,
} from '../lib/camera.ts'
import {
  CUT_SPEEDS,
  DEFAULT_CUT_SPEED,
  DEFAULT_DISSOLVE,
  DEFAULT_GLOW,
  DISSOLVE_LEVELS,
  GLOW_LEVELS,
  type CutSpeed,
  type DissolveLevel,
  type GlowLevel,
} from '../lib/cut.ts'
import { readFileStorage, writeFileStorage } from '../lib/file-storage.ts'
import { messages } from '../lib/i18n.ts'
import { readStorage, writeStorage } from '../lib/storage.ts'
import { claimInterruptedWork } from '../lib/work-lock.ts'

export const STATE_STORAGE_KEY = 'crosscut/state'

const LINK_PATTERN = /^https?:\/\/\S+$/i
const CAMERA_ID_PATTERN = /^c(\d+)$/
const LINK_DEBOUNCE_MILLISECONDS = 500

export const NOTICE_MESSAGES = messages.notice

export interface PersistedState {
  ratio: Ratio
  resolution: Resolution
  cutSpeed: CutSpeed
  glowLevel: GlowLevel
  dissolveLevel: DissolveLevel
  cameras: Camera[]
  nextId: number
  selectedId: string | null
  pendingIds: string[]
  notice: string | null
}

export interface AppState extends PersistedState {
  resumeInterruptedWork: () => Promise<void>
  addCamera: () => void
  removeCamera: (id: string) => void
  selectCamera: (id: string) => void
  setRatio: (ratio: Ratio) => void
  setResolution: (resolution: Resolution) => void
  setCutSpeed: (cutSpeed: CutSpeed) => void
  setGlowLevel: (level: GlowLevel) => void
  setDissolveLevel: (level: DissolveLevel) => void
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
    resolution: DEFAULT_RESOLUTION,
    cutSpeed: DEFAULT_CUT_SPEED,
    glowLevel: DEFAULT_GLOW,
    dissolveLevel: DEFAULT_DISSOLVE,
    cameras,
    nextId,
    selectedId: cameras[0]?.id ?? null,
    pendingIds: [],
    notice: null,
  }
}

function highestNumber(ids: readonly string[], pattern: RegExp): number {
  return Math.max(0, ...ids.map((id) => Number(pattern.exec(id)?.[1] ?? 0)))
}

function loadSelectedId(value: unknown, cameras: readonly Camera[]): string | null {
  const known = cameras.some((camera) => camera.id === value)

  return known ? (value as string) : (cameras[0]?.id ?? null)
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
      resolution: RESOLUTIONS.includes(parsed.resolution as Resolution)
        ? (parsed.resolution as Resolution)
        : DEFAULT_RESOLUTION,
      cutSpeed: CUT_SPEEDS.includes(parsed.cutSpeed as CutSpeed)
        ? (parsed.cutSpeed as CutSpeed)
        : DEFAULT_CUT_SPEED,
      glowLevel: GLOW_LEVELS.includes(parsed.glowLevel as GlowLevel)
        ? (parsed.glowLevel as GlowLevel)
        : DEFAULT_GLOW,
      dissolveLevel: DISSOLVE_LEVELS.includes(parsed.dissolveLevel as DissolveLevel)
        ? (parsed.dissolveLevel as DissolveLevel)
        : DEFAULT_DISSOLVE,
      cameras: parsed.cameras,
      nextId: Math.max(Number(parsed.nextId) || 0, highest + 1),
      selectedId: loadSelectedId(parsed.selectedId, parsed.cameras),
      pendingIds: loadPendingIds(parsed.pendingIds, parsed.cameras),
      notice: typeof parsed.notice === 'string' ? parsed.notice : null,
    }
  } catch {
    return null
  }
}

function replaceById<Item extends { id: string }>(
  items: readonly Item[],
  id: string,
  change: Partial<Item>,
): Item[] {
  return items.map((item) => (item.id === id ? { ...item, ...change } : item))
}

export function createAppStore(api: Pick<Api, 'linkDefaults' | 'fileDefaults'>): AppStore {
  const initial = loadState() ?? initialState()
  const linkTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const tokens = new Map<string, number>()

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

    return {
      ...initial,

      resumeInterruptedWork: async () => {
        const { pendingIds } = get()

        if (!(await claimInterruptedWork())) return

        await Promise.all(pendingIds.map(resumeCamera))
      },

      addCamera: () => {
        const { cameras, nextId } = get()
        const camera = createCamera(`c${nextId}`)

        set({
          cameras: [...cameras, camera],
          nextId: nextId + 1,
          selectedId: camera.id,
        })
      },

      removeCamera: (id) => {
        beginResolve(id)
        setPending(id, false)
        void writeFileStorage(cameraFileKey(id), null)

        const { selectedId } = get()
        const cameras = get().cameras.filter((camera) => camera.id !== id)

        set({ cameras, selectedId: selectedId === id ? (cameras[0]?.id ?? null) : selectedId })
      },

      selectCamera: (id) => set({ selectedId: id }),

      setRatio: (ratio) => set({ ratio }),

      setResolution: (resolution) => set({ resolution }),

      setCutSpeed: (cutSpeed) => set({ cutSpeed }),

      setGlowLevel: (glowLevel) => set({ glowLevel }),

      setDissolveLevel: (dissolveLevel) => set({ dissolveLevel }),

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
        const { cameras, pendingIds, ratio, resolution, cutSpeed, glowLevel, dissolveLevel } = get()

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

        set({ notice: null })

        return renderInput(ready, ratio, resolution, cutSpeed, glowLevel, dissolveLevel)
      },
    }
  })

  store.subscribe((current, previous) => {
    if (
      current.ratio === previous.ratio &&
      current.resolution === previous.resolution &&
      current.cutSpeed === previous.cutSpeed &&
      current.glowLevel === previous.glowLevel &&
      current.dissolveLevel === previous.dissolveLevel &&
      current.cameras === previous.cameras &&
      current.nextId === previous.nextId &&
      current.selectedId === previous.selectedId &&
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
        resolution: current.resolution,
        cutSpeed: current.cutSpeed,
        glowLevel: current.glowLevel,
        dissolveLevel: current.dissolveLevel,
        cameras: current.cameras,
        nextId: current.nextId,
        selectedId: current.selectedId,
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
