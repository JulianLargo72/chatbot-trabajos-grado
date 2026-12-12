import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export type Fixture = "respondida" | "fuera_de_dominio" | "sin_informacion" | "larga";

type Respuesta = { pregunta: string; respuesta: { respuesta: string; fuentes: unknown[]; tipo: string } };

export function fixture(nombre: Fixture): Respuesta {
  return JSON.parse(readFileSync(path.join(__dirname, "fixtures", `${nombre}.json`), "utf-8"));
}

type Paso = Fixture | "caida" | "lenta";

/** Simula el backend: cada consulta consume un paso; sin pasos, devuelve `respondida`. */
export async function simularApi(page: Page, pasos: Paso[] = []) {
  const estado = { consultas: 0 };
  await page.route("**/health", (ruta) =>
    ruta.fulfill({ json: { estado: "ok", indice_existe: true, clave_gemini_configurada: true } }),
  );
  await page.route("**/api/chat", async (ruta) => {
    const paso = pasos[estado.consultas] ?? "respondida";
    estado.consultas += 1;
    if (paso === "caida") return ruta.abort("failed");
    if (paso === "lenta") {
      await new Promise((r) => setTimeout(r, 4_000));
      return ruta.fulfill({ json: fixture("respondida").respuesta }).catch(() => {});
    }
    return ruta.fulfill({ json: fixture(paso).respuesta });
  });
  return estado;
}

/** Abre la app y espera su primer efecto (el /health al montar): así React ya hidrató. */
export async function abrir(page: Page, ruta = "/") {
  const montada = page.waitForRequest("**/health");
  await page.goto(ruta);
  await montada;
}

export async function preguntar(page: Page, texto: string) {
  await page.getByRole("textbox", { name: "Tu pregunta" }).fill(texto);
  await page.getByRole("button", { name: "Enviar" }).click();
}

export async function medirDiseno(page: Page) {
  // Dos fotogramas: deja que corran los efectos de scroll antes de medir
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return page.evaluate(() => ({
    altoDocumento: document.documentElement.scrollHeight,
    altoVentana: window.innerHeight,
    anchoDocumento: document.documentElement.scrollWidth,
    anchoVentana: window.innerWidth,
    scrollMain: document.querySelector("main")?.scrollTop ?? -1,
  }));
}

export async function esperarRespuesta(page: Page, nombre: Fixture) {
  const texto = fixture(nombre).respuesta.respuesta.slice(0, 25);
  await expect(page.getByText(texto, { exact: false }).first()).toBeVisible();
}
