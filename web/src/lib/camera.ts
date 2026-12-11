import { CUT_SPEED_PRESETS, type CutSpeed, type GlowLevel } from './cut.ts'
import { messages } from './i18n.ts'

export const RATIOS = ['16:9', '4:3', '1:1', '3:4', '9:16'] as const

export type Ratio = (typeof RATIOS)[number]

export const RESOLUTIONS: Record<Ratio, readonly [number, number]> = {
  '16:9': [1280, 720],
  '4:3': [960, 720],
  '1:1': [720, 720],
  '3:4': [720, 960],
  '9:16': [720, 1280],
}

export const MINIMUM_CAMERA_COUNT = 2

export type Source = { kind: 'link'; url: string } | { kind: 'file'; name: string; path: string }

export interface Camera {
  id: string
  source: Source | null
  label: string
  defaultLabel: string | null
  thumbnailUrl: string | null
}

export interface RenderCameraInput {
  url: string | null
  path: string | null
}

export interface RenderInput {
  width: number
  height: number
  cameras: RenderCameraInput[]
  min_bars: number
  max_bars: number
  glow_intensity: GlowLevel
  focus_images?: string[]
}

export function createCamera(id: string): Camera {
  return { id, source: null, label: '', defaultLabel: null, thumbnailUrl: null }
}

export function cameraNumber(index: number): string {
  return String(index + 1)
}

export function chosenLabel(camera: Camera): string | null {
  return camera.label || camera.defaultLabel || null
}

export function displayLabel(camera: Camera, index: number): string {
  return chosenLabel(camera) ?? messages.camera.numbered(cameraNumber(index))
}

export function sourceText(source: Source | null): string {
  if (!source) return ''

  return source.kind === 'link' ? source.url : source.name
}

export function renderInput(
  cameras: readonly Camera[],
  ratio: Ratio,
  cutSpeed: CutSpeed,
  glowLevel: GlowLevel,
  focusImages: readonly string[] = [],
): RenderInput {
  const [width, height] = RESOLUTIONS[ratio]
  const { minBars, maxBars } = CUT_SPEED_PRESETS[cutSpeed]

  return {
    width,
    height,
    cameras: cameras.map((camera) => ({
      url: camera.source?.kind === 'link' ? camera.source.url : null,
      path: camera.source?.kind === 'file' ? camera.source.path : null,
    })),
    min_bars: minBars,
    max_bars: maxBars,
    glow_intensity: glowLevel,
    ...(focusImages.length ? { focus_images: [...focusImages] } : {}),
  }
}
