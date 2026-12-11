import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://127.0.0.1:4186', ...devices['iPhone 13'], defaultBrowserType: 'chromium' },
  webServer: { command: 'npm run preview -- --port 4186', url: 'http://127.0.0.1:4186', reuseExistingServer: !process.env.CI },
  reporter: 'list'
});
