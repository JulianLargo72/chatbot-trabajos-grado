import { defineConfig } from "@playwright/test";
import { dispositivos } from "./e2e/dispositivos";

// Prueba de humo contra la aplicación publicada: no simula la API y hace una consulta real.
// E2E_URL cambia el destino (por ejemplo, una vista previa de Vercel).
export default defineConfig({
  testDir: "e2e",
  testMatch: "**/produccion.spec.ts",
  retries: 1,
  timeout: 150_000,
  reporter: "list",
  use: { baseURL: process.env.E2E_URL ?? "https://chatbot-trabajos-grado-frontend.vercel.app" },
  projects: dispositivos,
});
