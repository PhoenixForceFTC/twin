import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:4178'
export default defineConfig({
  testDir: './tests',
  workers: 1,
  use: {
    baseURL,
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command:
      'pnpm --filter @twin/studio exec vite build --mode link-test --outDir .playwright-dist && pnpm --filter @twin/studio exec vite preview --outDir .playwright-dist --host 127.0.0.1 --port 4178 --strictPort',
    url: baseURL,
  },
})
