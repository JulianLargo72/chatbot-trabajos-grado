import { defineConfig } from "@playwright/test";
import { dispositivos } from "./e2e/dispositivos";

const PUERTO = 3210;
const URL_APP = `http://localhost:${PUERTO}`;

// La API se simula con page.route. Apuntar el frontend a su propio origen evita CORS.
export default defineConfig({
  testDir: "e2e",
  testIgnore: "**/produccion.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: URL_APP, trace: "on-first-retry" },
  projects: dispositivos,
  webServer: {
    command: `npm run build && npm run start -- --port ${PUERTO}`,
    url: URL_APP,
    timeout: 240_000,
    reuseExistingServer: false,
    env: { NEXT_PUBLIC_API_URL: URL_APP },
  },
});
