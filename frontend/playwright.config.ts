import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 90000,
  expect: { timeout: 12000 },
  reporter: process.env.MODO_BROWSER_REPORT
    ? [["list"], ["json", { outputFile: process.env.MODO_BROWSER_REPORT }]]
    : "list",
  use: {
    baseURL: process.env.MODO_BROWSER_URL ?? "http://localhost:3000",
    browserName: "chromium",
    actionTimeout: 12000,
    trace: process.env.CI ? "off" : "retain-on-failure",
  },
});
