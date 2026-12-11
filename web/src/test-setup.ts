import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

Object.defineProperties(navigator, {
  languages: { value: ['ko-KR'], configurable: true },
  language: { value: 'ko-KR', configurable: true },
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
})
