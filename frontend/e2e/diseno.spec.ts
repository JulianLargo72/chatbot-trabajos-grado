import { expect, test } from "@playwright/test";
import { abrir, esperarRespuesta, fixture, medirDiseno, preguntar, simularApi } from "./ayudas";

// Invariantes de la interfaz en cualquier pantalla: la app no se desplaza como página (solo
// `main`), no hay scroll horizontal, el estado vacío empieza arriba y la caja de escritura
// queda siempre a la vista.

test("estado vacío: la página no se desplaza", async ({ page }) => {
  await simularApi(page);
  await abrir(page);
  const m = await medirDiseno(page);
  expect(m.altoDocumento).toBeLessThanOrEqual(m.altoVentana + 1);
});

test("estado vacío: main empieza arriba y el título se ve", async ({ page }) => {
  await simularApi(page);
  await abrir(page);
  const m = await medirDiseno(page);
  expect(m.scrollMain).toBe(0);
  await expect(page.getByRole("heading", { level: 2 })).toBeInViewport();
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

test("la caja de escritura y el botón quedan dentro de la pantalla", async ({ page }) => {
  await simularApi(page, ["larga"]);
  await abrir(page);
  await expect(page.getByRole("textbox", { name: "Tu pregunta" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Enviar" })).toBeInViewport();
  await preguntar(page, fixture("larga").pregunta);
  await esperarRespuesta(page, "larga");
  await expect(page.getByRole("textbox", { name: "Tu pregunta" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Enviar" })).toBeInViewport();
});

test("la respuesta nueva empieza en el borde superior de la conversación", async ({ page }) => {
  await simularApi(page, ["larga"]);
  await abrir(page);
  await preguntar(page, fixture("larga").pregunta);
  await esperarRespuesta(page, "larga");
  const mensaje = page.getByLabel("Conversación").locator(":scope > *").last();
  // Contra el borde de `main`, esperando a que termine la animación de entrada del mensaje. Si la
  // conversación cabe entera (pantallas grandes) no hay nada que desplazar y basta con no poder bajar más.
  await expect
    .poll(() =>
      mensaje.evaluate((el) => {
        const main = document.querySelector("main")!;
        const alineado = Math.abs(el.getBoundingClientRect().top - main.getBoundingClientRect().top) <= 1;
        const alFinal = main.scrollTop + main.clientHeight >= main.scrollHeight - 1;
        return alineado || alFinal;
      }),
    )
    .toBe(true);
});

test("Nueva conversación vuelve a mostrar el estado vacío desde arriba", async ({ page }) => {
  await simularApi(page, ["larga"]);
  await abrir(page);
  await preguntar(page, fixture("larga").pregunta);
  await esperarRespuesta(page, "larga");
  await page.getByRole("button", { name: "Nueva conversación" }).click();
  await expect(page.getByRole("heading", { level: 2 })).toBeInViewport();
  const m = await medirDiseno(page);
  expect(m.scrollMain).toBe(0);
});

test("el botón del encabezado separa Nueva de conversación", async ({ page }) => {
  const ancho = page.viewportSize()?.width ?? 0;
  test.skip(ancho <= 480, "En pantallas estrechas solo se ve la primera palabra");
  await simularApi(page, ["larga"]);
  await abrir(page);
  await preguntar(page, fixture("larga").pregunta);
  await esperarRespuesta(page, "larga");
  const boton = page.getByRole("button", { name: "Nueva conversación" });
  const separacion = await boton.evaluate((el) => {
    const texto = document.createRange();
    texto.selectNodeContents(el.firstChild!);
    const resto = el.querySelector("span")!.getBoundingClientRect();
    return resto.left - texto.getBoundingClientRect().right;
  });
  expect(separacion).toBeGreaterThanOrEqual(3);
});

test("las tres preguntas de ejemplo se ven sin desplazar", async ({ page }) => {
  const alto = page.viewportSize()?.height ?? 0;
  test.skip(alto < 500, "En horizontal no cabe: ahí se desplaza solo main");
  await simularApi(page, []);
  await abrir(page);
  const m = await page.evaluate(() => {
    const ultimo = [...document.querySelectorAll("section button")].at(-1)!.getBoundingClientRect();
    return {
      fondoEjemplo: ultimo.bottom,
      fondoMain: document.querySelector("main")!.getBoundingClientRect().bottom,
    };
  });
  expect(m.fondoEjemplo).toBeLessThanOrEqual(m.fondoMain);
});

// Safari en iOS no cambia innerHeight al abrir el teclado: solo visualViewport. Se simula así.
async function simularTeclado(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    const visual = Object.assign(new EventTarget(), {
      height: window.innerHeight,
      width: window.innerWidth,
      scale: 1,
      offsetTop: 0,
    });
    Object.defineProperty(window, "visualViewport", { get: () => visual });
    Object.assign(window, {
      abrirTeclado: (alto: number) => {
        visual.height = alto;
        visual.dispatchEvent(new Event("resize"));
      },
    });
  });
}

for (const [caso, alto, encabezadoVisible] of [
  ["vertical", 360, true],
  ["horizontal", 90, false],
] as const) {
  test(`con el teclado abierto (${caso}) la caja queda justo encima de él`, async ({ page }) => {
    await simularTeclado(page);
    await simularApi(page);
    await abrir(page);
    await page.getByRole("textbox", { name: "Tu pregunta" }).focus();
    await page.evaluate(
      (h) => (window as unknown as { abrirTeclado: (h: number) => void }).abrirTeclado(h),
      alto,
    );
    const caja = page.locator("form");
    await expect(async () => {
      const borde = await caja.evaluate((f) => f.getBoundingClientRect().bottom);
      expect(borde).toBeLessThanOrEqual(alto + 1);
      expect(borde).toBeGreaterThan(alto - 24);
    }).toPass();
    await expect(page.getByRole("banner")).toBeVisible({ visible: encabezadoVisible });
  });
}
