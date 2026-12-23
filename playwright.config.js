import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  expect: { timeout: 10000 },
  use: {
    baseURL,
    browserName: 'chromium',
    locale: 'ru-RU',
    // Exercise WebGL 2 on CI runners without a GPU.
    launchOptions: { args: ['--enable-unsafe-swiftshader'] }
  },
  webServer: {
    command: 'python3 -m http.server 4173 --bind 127.0.0.1 --directory dist',
    url: baseURL,
    stderr: 'ignore'
  }
})
