import { defineConfig } from '@playwright/test'

// The short default queue of http.server drops connections when several pages
// load at once.
const server = 'import http.server as h; h.ThreadingHTTPServer.request_queue_size = 128; h.test(h.SimpleHTTPRequestHandler, h.ThreadingHTTPServer, port=4173, bind=\'127.0.0.1\')'
const baseURL = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  // CI renders in software on shared runners, which vary a lot in speed.
  timeout: process.env.CI ? 90000 : 30000,
  expect: { timeout: process.env.CI ? 30000 : 10000 },
  use: {
    baseURL,
    browserName: 'chromium',
    locale: 'ru-RU',
    // Exercise WebGL 2 on CI runners without a GPU.
    launchOptions: { args: ['--enable-unsafe-swiftshader'] }
  },
  webServer: {
    command: `python3 -c "${server}"`,
    cwd: 'dist',
    url: baseURL,
    stderr: 'ignore'
  }
})
