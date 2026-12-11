import { afterEach, describe, expect, it, vi } from 'vitest'

import { detectLocale } from './i18n.ts'

const ORIGINAL_LANGUAGES = navigator.languages
const ORIGINAL_LANGUAGE = navigator.language

function stubNavigator(languages: readonly string[], language: string) {
  Object.defineProperties(navigator, {
    languages: { value: languages, configurable: true },
    language: { value: language, configurable: true },
  })
}

describe('detectLocale', () => {
  afterEach(() => {
    stubNavigator(ORIGINAL_LANGUAGES, ORIGINAL_LANGUAGE)
    vi.resetModules()
  })

  it('maps a Korean region tag to ko', () => {
    expect(detectLocale(['ko-KR'])).toBe('ko')
  })

  it('maps simplified and traditional Chinese tags to zh', () => {
    expect(detectLocale(['zh-CN'])).toBe('zh')
    expect(detectLocale(['zh-TW'])).toBe('zh')
  })

  it('maps a British English tag to en', () => {
    expect(detectLocale(['en-GB'])).toBe('en')
  })

  it('picks the first supported language', () => {
    expect(detectLocale(['fr-FR', 'zh-CN'])).toBe('zh')
  })

  it('falls back to en when no language is supported', () => {
    expect(detectLocale(['fr-FR', 'de'])).toBe('en')
  })

  it('uses navigator.language when navigator.languages is empty', async () => {
    stubNavigator([], 'zh-CN')
    vi.resetModules()

    const { locale } = await import('./i18n.ts')

    expect(locale).toBe('zh')
  })
})
