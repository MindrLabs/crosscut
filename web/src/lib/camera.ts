import { CUT_SPEED_PRESETS, type CutSpeed, type DissolveLevel, type GlowLevel } from './cut.ts'
import { messages } from './i18n.ts'

export const RATIOS = ['16:9', '4:3', '1:1', '3:4', '9:16'] as const

export type Ratio = (typeof RATIOS)[number]

const RATIO_TERMS: Record<Ratio, readonly [number, number]> = {
  '16:9': [16, 9],
  '4:3': [4, 3],
  '1:1': [1, 1],
  '3:4': [3, 4],
  '9:16': [9, 16],
}

export const RESOLUTIONS = [720, 1080, 2160] as const

export type Resolution = (typeof RESOLUTIONS)[number]

export const DEFAULT_RESOLUTION: Resolution = 720

export const RESOLUTION_LABELS: Record<Resolution, string> = {
  720: '720p',
  1080: '1080p',
  2160: '4K',
}

export function frameSize(ratio: Ratio, resolution: Resolution): readonly [number, number] {
  const [horizontal, vertical] = RATIO_TERMS[ratio]
  const scale = resolution / Math.min(horizontal, vertical)

  return [horizontal * scale, vertical * scale]
}

export const MINIMUM_CAMERA_COUNT = 2

const LINK_PATTERN = /^https?:\/\/\S+$/i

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
  dissolve_duration: DissolveLevel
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

export function isLink(url: string): boolean {
  return LINK_PATTERN.test(url)
}

export function isIncompleteLink(source: Source | null): boolean {
  return source?.kind === 'link' && !isLink(source.url)
}

export function sourceText(source: Source | null): string {
  if (!source) return ''

  return source.kind === 'link' ? source.url : source.name
}

export function renderInput(
  cameras: readonly Camera[],
  ratio: Ratio,
  resolution: Resolution,
  cutSpeed: CutSpeed,
  glowLevel: GlowLevel,
  dissolveLevel: DissolveLevel,
): RenderInput {
  const [width, height] = frameSize(ratio, resolution)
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
    dissolve_duration: dissolveLevel,
  }
}
