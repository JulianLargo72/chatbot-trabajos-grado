import { expect, test } from "@playwright/test";
import { abrir, esperarRespuesta, fixture, medirDiseno, preguntar, simularApi } from "./ayudas";

test("el estado vacío muestra el título y las preguntas de ejemplo", async ({ page }) => {
  await simularApi(page);
  await abrir(page);
  await expect(
    page.getByRole("heading", { name: "Resuelve tus dudas sobre el formato del trabajo de grado" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /extensión máxima del resumen/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /secciones tiene el anteproyecto/ })).toBeVisible();
});

test("una pregunta se responde con su fuente", async ({ page }) => {
  await simularApi(page, ["respondida"]);
  await abrir(page);
  await preguntar(page, fixture("respondida").pregunta);
  await esperarRespuesta(page, "respondida");
  await expect(page.getByLabel("Fuentes", { exact: true })).toContainText("Formato de proyecto de grado · p. 1");
});

test("una pregunta fuera del tema se responde sin fuentes", async ({ page }) => {
  await simularApi(page, ["fuera_de_dominio"]);
  await abrir(page);
  await preguntar(page, fixture("fuera_de_dominio").pregunta);
  await esperarRespuesta(page, "fuera_de_dominio");
  await expect(page.getByLabel("Fuentes", { exact: true })).toHaveCount(0);
});

test("un error ofrece Reintentar y la segunda consulta responde", async ({ page }) => {
  const api = await simularApi(page, ["caida", "respondida"]);
  await abrir(page);
  await preguntar(page, fixture("respondida").pregunta);
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await esperarRespuesta(page, "respondida");
  expect(api.consultas).toBe(2);
});

test("recargar conserva el historial", async ({ page }) => {
  await simularApi(page, ["respondida"]);
  await abrir(page);
  await preguntar(page, fixture("respondida").pregunta);
  await esperarRespuesta(page, "respondida");
  const montada = page.waitForRequest("**/health");
  await page.reload();
  await montada;
  await esperarRespuesta(page, "respondida");
  await expect(page.getByRole("button", { name: "Nueva conversación" })).toBeVisible();
});

test("Nueva conversación borra el historial y vuelve al estado vacío", async ({ page }) => {
  await simularApi(page, ["respondida"]);
  await abrir(page);
  await preguntar(page, fixture("respondida").pregunta);
  await esperarRespuesta(page, "respondida");
  await page.getByRole("button", { name: "Nueva conversación" }).click();
  await expect(
    page.getByRole("heading", { name: "Resuelve tus dudas sobre el formato del trabajo de grado" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Nueva conversación" })).toHaveCount(0);
});

test("un texto largo sin espacios y una respuesta larga no desbordan", async ({ page }) => {
  await simularApi(page, ["larga"]);
  await abrir(page);
  await preguntar(page, "a".repeat(300));
  await esperarRespuesta(page, "larga");
  const medidas = await medirDiseno(page);
  expect(medidas.anchoDocumento).toBeLessThanOrEqual(medidas.anchoVentana);
  const desbordaMain = await page.evaluate(() => {
    const m = document.querySelector("main");
    return m ? m.scrollWidth > m.clientWidth : false;
  });
  expect(desbordaMain).toBe(false);
});

test("en escritorio Enter envía y Shift+Enter hace salto de línea", async ({ page }, info) => {
  test.skip(info.project.name !== "escritorio", "El comportamiento táctil se decide en la Fase 1");
  await simularApi(page, ["respondida"]);
  await abrir(page);
  const caja = page.getByRole("textbox", { name: "Tu pregunta" });
  await caja.fill("línea 1");
  await caja.press("Shift+Enter");
  await caja.pressSequentially("línea 2");
  await expect(caja).toHaveValue("línea 1\nlínea 2");
  await caja.press("Enter");
  await esperarRespuesta(page, "respondida");
});
