import { expect, test } from "@playwright/test";
import { medirDiseno } from "./ayudas";

// Solo corre con `npm run test:e2e:prod`: usa la aplicación publicada y su backend reales.

async function abrirProduccion(page: import("@playwright/test").Page) {
  const montada = page.waitForRequest("**/health");
  await page.goto("/");
  await montada;
}

test("la pantalla inicial no se desplaza, empieza arriba y los créditos cargan", async ({ page }) => {
  await abrirProduccion(page);
  await expect(page.getByRole("heading", { level: 2, name: /Resuelve tus dudas/ })).toBeInViewport();
  const m = await medirDiseno(page);
  expect(m.altoDocumento).toBeLessThanOrEqual(m.altoVentana + 1);
  expect(m.anchoDocumento).toBeLessThanOrEqual(m.anchoVentana);
  expect(m.scrollMain).toBe(0);
  await page.getByRole("link", { name: "Créditos" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Créditos" })).toBeVisible();
  await expect(page.getByRole("link", { name: "CC BY-SA 4.0" })).toBeVisible();
});

test("una pregunta real se responde con su fuente", async ({ page }) => {
  await abrirProduccion(page);
  await page.getByRole("textbox", { name: "Tu pregunta" }).fill("¿Cuál es la extensión máxima del resumen?");
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByLabel("Fuentes", { exact: true })).toContainText(/p\. \d+/, { timeout: 120_000 });
  await expect(page.getByRole("button", { name: "Reintentar" })).toHaveCount(0);
  const m = await medirDiseno(page);
  expect(m.altoDocumento).toBeLessThanOrEqual(m.altoVentana + 1);
});
