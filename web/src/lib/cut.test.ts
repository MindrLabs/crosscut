import { describe, expect, it } from 'vitest'

import { CUT_SPEED_PRESETS, DEFAULT_CUT_SPEED } from './cut.ts'

describe('CUT_SPEED_PRESETS', () => {
  it('uses 1–2, 2–4 and 4–8 bars', () => {
    expect(CUT_SPEED_PRESETS.fast).toMatchObject({ minBars: 1, maxBars: 2 })
    expect(CUT_SPEED_PRESETS.normal).toMatchObject({ minBars: 2, maxBars: 4 })
    expect(CUT_SPEED_PRESETS.slow).toMatchObject({ minBars: 4, maxBars: 8 })
    expect(DEFAULT_CUT_SPEED).toBe('normal')
  })
})
