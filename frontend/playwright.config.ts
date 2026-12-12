import { defineConfig, devices } from "@playwright/test";

const PUERTO = 3210;
const URL_APP = `http://localhost:${PUERTO}`;

// La API se simula con page.route. Apuntar el frontend a su propio origen evita CORS.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: URL_APP, trace: "on-first-retry" },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    { name: "ipad-mini", use: { ...devices["iPad Mini"] } },
    { name: "iphone-se", use: { ...devices["iPhone SE"] } },
    { name: "iphone-15", use: { ...devices["iPhone 15"] } },
    { name: "pixel-7", use: { ...devices["Pixel 7"] } },
    { name: "galaxy-s8", use: { ...devices["Galaxy S8"] } },
    {
      name: "celular-horizontal",
      use: { ...devices["Pixel 7"], viewport: { width: 844, height: 390 } },
    },
  ],
  webServer: {
    command: `npm run build && npm run start -- --port ${PUERTO}`,
    url: URL_APP,
    timeout: 240_000,
    reuseExistingServer: false,
    env: { NEXT_PUBLIC_API_URL: URL_APP },
  },
});
