import { expect, test } from "@playwright/test";
import { abrir, esperarRespuesta, fixture, medirDiseno, preguntar, simularApi } from "./ayudas";

// Invariantes de la interfaz en cualquier pantalla: la app no se desplaza como página (solo
// `main`), no hay scroll horizontal y el estado vacío empieza arriba.
//
// Los dispositivos de las listas fallan hoy; `test.fail` mantiene el CI en verde y obliga a quitar
// el marcador cuando la Fase 1 (fix/movil-scroll-teclado) corrija el error.
//
// M1 depende de la altura del contenido, y esa depende de las fuentes del sistema: en Linux (el
// entorno del CI) el Galaxy S8 también falla; en Windows todavía cabe justo.
const FALLA_M1 = [
  "iphone-se",
  "iphone-15",
  "celular-horizontal",
  ...(process.platform === "linux" ? ["galaxy-s8"] : []),
];
const FALLA_M2 = ["iphone-se", "iphone-15", "galaxy-s8", "celular-horizontal"];

test("estado vacío: la página no se desplaza (M1)", async ({ page }, info) => {
  test.fail(FALLA_M1.includes(info.project.name), "M1: el <p role=status> absoluto estira el documento");
  await simularApi(page);
  await abrir(page);
  const m = await medirDiseno(page);
  expect(m.altoDocumento).toBeLessThanOrEqual(m.altoVentana + 1);
});

test("estado vacío: main empieza arriba (M2)", async ({ page }, info) => {
  test.fail(FALLA_M2.includes(info.project.name), "M2: scrollIntoView desplaza el estado vacío");
  await simularApi(page);
  await abrir(page);
  const m = await medirDiseno(page);
  expect(m.scrollMain).toBe(0);
});

test("estado vacío: sin scroll horizontal", async ({ page }) => {
  await simularApi(page);
  await abrir(page);
  const m = await medirDiseno(page);
  expect(m.anchoDocumento).toBeLessThanOrEqual(m.anchoVentana);
});

test("con conversación: sin scroll de página ni horizontal", async ({ page }) => {
  await simularApi(page, ["larga"]);
  await abrir(page);
  await preguntar(page, fixture("larga").pregunta);
  await esperarRespuesta(page, "larga");
  const m = await medirDiseno(page);
  expect(m.altoDocumento).toBeLessThanOrEqual(m.altoVentana + 1);
  expect(m.anchoDocumento).toBeLessThanOrEqual(m.anchoVentana);
});
