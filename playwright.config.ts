import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  timeout: 240_000,
  workers: 4,
  reporter: "list",
  use: {
    baseURL: "http://localhost:4173/everglow/",
    launchOptions: { executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
  },
  webServer: { command: "node scripts/serve.mjs", url: "http://localhost:4173/everglow/", reuseExistingServer: true },
});
