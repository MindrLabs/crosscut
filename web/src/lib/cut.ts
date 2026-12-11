export const CUT_SPEEDS = ['fast', 'normal', 'slow'] as const

export type CutSpeed = (typeof CUT_SPEEDS)[number]

export const DEFAULT_CUT_SPEED: CutSpeed = 'normal'

export interface CutSpeedPreset {
  label: string
  minBars: number
  maxBars: number
}

export const CUT_SPEED_PRESETS: Record<CutSpeed, CutSpeedPreset> = {
  fast: { label: '빠르게', minBars: 1, maxBars: 2 },
  normal: { label: '보통', minBars: 2, maxBars: 4 },
  slow: { label: '느리게', minBars: 4, maxBars: 8 },
}

export const GLOW_LEVELS = [0, 0.3, 0.6, 1] as const

export type GlowLevel = (typeof GLOW_LEVELS)[number]

export const DEFAULT_GLOW: GlowLevel = 0

export const GLOW_LABELS: Record<GlowLevel, string> = {
  0: '끔',
  0.3: '약하게',
  0.6: '보통',
  1: '강하게',
}

export function cutSpeedHint(speed: CutSpeed): string {
  const { minBars, maxBars } = CUT_SPEED_PRESETS[speed]

  return `${minBars}–${maxBars}마디마다 바뀌어요`
}
