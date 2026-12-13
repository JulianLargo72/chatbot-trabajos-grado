import { expect, test, type Page } from "@playwright/test";
import { abrir, esperarRespuesta, fixture, medirDiseno, preguntar, simularApi } from "./ayudas";

const CLAVE = "clave-de-prueba-larga";

const calificacion = (id: number, util: boolean) => ({
  id,
  creada_en: "2026-12-12T10:00:00+00:00",
  pregunta: `Pregunta de prueba ${id}`,
  respuesta: "Una respuesta de prueba bastante larga ".repeat(6),
  fuentes: [{ documento: "a.pdf", nombre: "Formato de proyecto de grado", pagina: "1", puntaje: 0.7 }],
  tipo: "respondida",
  util,
});

/** Simula la API administrativa: solo responde 200 con la clave correcta. */
async function simularAdmin(page: Page) {
  const llamadas: { ruta: string; clave: string | undefined }[] = [];
  const autorizado = (clave: string | undefined) => clave === CLAVE;
  await page.route("**/api/admin/calificaciones**", (ruta) => {
    const clave = ruta.request().headers()["x-admin-key"];
    llamadas.push({ ruta: ruta.request().url(), clave });
    if (!autorizado(clave)) return ruta.fulfill({ status: 401, json: { detail: "inválida" } });
    return ruta.fulfill({
      json: {
        resumen: { total: 2, utiles: 1, no_utiles: 1 },
        calificaciones: [calificacion(2, false), calificacion(1, true)],
      },
    });
  });
  await page.route("**/api/admin/ingest", (ruta) => {
    const clave = ruta.request().headers()["x-admin-key"];
    llamadas.push({ ruta: ruta.request().url(), clave });
    if (!autorizado(clave)) return ruta.fulfill({ status: 401, json: { detail: "inválida" } });
    return ruta.fulfill({
      json: { documentos: 2, paginas: 6, fragmentos: 9, vectores: 9, verificacion_ok: true, segundos: 2.2 },
    });
  });
  return llamadas;
}

test("la clave incorrecta no abre el panel y la correcta sí", async ({ page }) => {
  const llamadas = await simularAdmin(page);
  await page.goto("/admin");
  await page.getByLabel("Clave de administrador").fill("clave-mala");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "La clave" })).toHaveText(
    "La clave no es correcta.",
  );
  await expect(page.getByRole("heading", { name: "Calificaciones" })).toHaveCount(0);

  await page.getByLabel("Clave de administrador").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Calificaciones" })).toBeVisible();
  await expect(page.getByText("Pregunta de prueba 2")).toBeVisible();
  await expect(page.getByText("No útil", { exact: true }).first()).toBeVisible();

  // La clave solo viaja en la cabecera, nunca en la URL ni en el almacenamiento del navegador
  expect(llamadas.every((l) => !l.ruta.includes(CLAVE))).toBe(true);
  const guardado = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(guardado).not.toContain(CLAVE);
});

test("reindexar muestra el resultado y cerrar sesión pide la clave de nuevo", async ({ page }) => {
  await simularAdmin(page);
  await page.goto("/admin");
  await page.getByLabel("Clave de administrador").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("button", { name: "Reindexar documentos" }).click();
  await expect(page.getByRole("status")).toContainText("2 documentos, 6 páginas, 9 fragmentos y 9 vectores");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.getByLabel("Clave de administrador")).toHaveValue("");
});

test("la pantalla de administración cabe en el dispositivo y no bloquea la política de contenido", async ({
  page,
}) => {
  const bloqueos: string[] = [];
  page.on("console", (m) => {
    if (/content security policy|refused to/i.test(m.text())) bloqueos.push(m.text());
  });
  await simularAdmin(page);
  await page.goto("/admin");
  const antes = await medirDiseno(page);
  expect(antes.anchoDocumento).toBeLessThanOrEqual(antes.anchoVentana);
  await page.getByLabel("Clave de administrador").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Calificaciones" })).toBeVisible();
  await page.getByText("Ver respuesta").first().click();
  const despues = await medirDiseno(page);
  expect(despues.altoDocumento).toBeLessThanOrEqual(despues.altoVentana + 1);
  expect(despues.anchoDocumento).toBeLessThanOrEqual(despues.anchoVentana);
  expect(bloqueos).toEqual([]);
});

test("desde /admin se vuelve al asistente", async ({ page }) => {
  await page.goto("/admin");
  await page.getByRole("link", { name: "Volver al asistente" }).click();
  await expect(page).toHaveURL("/");
});

test("/admin no se indexa ni se guarda en caché", async ({ request }) => {
  const h = (await request.get("/admin")).headers();
  expect(h["x-robots-tag"]).toBe("noindex, nofollow");
  expect(h["cache-control"]).toBe("no-store");
});

test("el estudiante califica una respuesta y se envía la pregunta con la respuesta", async ({ page }) => {
  await simularApi(page, ["respondida"]);
  const enviados: unknown[] = [];
  await page.route("**/api/feedback", (ruta) => {
    enviados.push(ruta.request().postDataJSON());
    return ruta.fulfill({ status: 204 });
  });
  await abrir(page);
  await preguntar(page, fixture("respondida").pregunta);
  await esperarRespuesta(page, "respondida");
  await page.getByRole("button", { name: "Útil", exact: true }).click();
  await expect(page.getByText(/Gracias por tu opinión/).first()).toBeVisible();
  expect(enviados).toHaveLength(1);
  expect(enviados[0]).toMatchObject({
    pregunta: fixture("respondida").pregunta,
    respuesta: fixture("respondida").respuesta.respuesta,
    tipo: "respondida",
    util: true,
  });
  // Al recargar la sesión no se vuelve a ofrecer calificar la misma respuesta
  await page.reload();
  await expect(page.getByRole("button", { name: "Útil", exact: true })).toHaveCount(0);
});

test("si no se puede guardar la calificación se avisa y se puede reintentar", async ({ page }) => {
  await simularApi(page, ["respondida"]);
  let intentos = 0;
  await page.route("**/api/feedback", (ruta) => {
    intentos += 1;
    return intentos === 1
      ? ruta.fulfill({ status: 503, json: { detail: "x" } })
      : ruta.fulfill({ status: 204 });
  });
  await abrir(page);
  await preguntar(page, fixture("respondida").pregunta);
  await esperarRespuesta(page, "respondida");
  await page.getByRole("button", { name: "No útil", exact: true }).click();
  await expect(page.getByText(/no está disponible/).first()).toBeVisible();
  await page.getByRole("button", { name: "No útil", exact: true }).click();
  await expect(page.getByText(/Gracias por tu opinión/).first()).toBeVisible();
});
