import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfiguration from './vite.config.ts'

export default mergeConfig(
  viteConfiguration,
  defineConfig({
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['./src/test-setup.ts'],
    },
  }),
)
