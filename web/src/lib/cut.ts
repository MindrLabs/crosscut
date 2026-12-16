import { messages } from './i18n.ts'

export const CUT_SPEEDS = ['fast', 'normal', 'slow'] as const

export type CutSpeed = (typeof CUT_SPEEDS)[number]

export const DEFAULT_CUT_SPEED: CutSpeed = 'normal'

export interface CutSpeedPreset {
  label: string
  minBars: number
  maxBars: number
}

export const CUT_SPEED_PRESETS: Record<CutSpeed, CutSpeedPreset> = {
  fast: { label: messages.cut.speeds.fast, minBars: 1, maxBars: 2 },
  normal: { label: messages.cut.speeds.normal, minBars: 2, maxBars: 4 },
  slow: { label: messages.cut.speeds.slow, minBars: 4, maxBars: 8 },
}

export const GLOW_LEVELS = [0, 0.3, 0.6, 1] as const

export type GlowLevel = (typeof GLOW_LEVELS)[number]

export const DEFAULT_GLOW: GlowLevel = 0

export const GLOW_LABELS: Record<GlowLevel, string> = messages.cut.glowLevels

export const DISSOLVE_LEVELS = [0, 0.1, 0.2, 0.33] as const

export type DissolveLevel = (typeof DISSOLVE_LEVELS)[number]

export const DEFAULT_DISSOLVE: DissolveLevel = 0

export const DISSOLVE_LABELS: Record<DissolveLevel, string> = messages.cut.dissolveLevels
