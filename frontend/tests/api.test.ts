import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_URL, ErrorApi, despertarBackend, enviarPregunta } from "@/lib/api";
import type { RespuestaChat } from "@/lib/tipos";

const ok: RespuestaChat = {
  respuesta: "- 250 palabras",
  fuentes: [{ documento: "a.pdf", nombre: "Formato de anteproyecto", pagina: "3", puntaje: 0.8 }],
  tipo: "respondida",
};

function respuesta(status: number, cuerpo: unknown = {}, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(cuerpo), { status, headers });
}

const fetchSimulado = vi.fn();

beforeEach(() => {
  fetchSimulado.mockReset();
  vi.stubGlobal("fetch", fetchSimulado);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function falla(pregunta = "una pregunta") {
  try {
    await enviarPregunta(pregunta);
  } catch (e) {
    return e as ErrorApi;
  }
  throw new Error("Debía fallar");
}

describe("enviarPregunta", () => {
  it("envía la pregunta por POST y devuelve la respuesta tipada", async () => {
    fetchSimulado.mockResolvedValue(respuesta(200, ok));
    await expect(enviarPregunta("¿Cuánto mide?")).resolves.toEqual(ok);
    const [url, init] = fetchSimulado.mock.calls[0];
    expect(url).toBe(`${API_URL}/api/chat`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ pregunta: "¿Cuánto mide?" });
  });

  it("503 con Retry-After es cuota agotada", async () => {
    fetchSimulado.mockResolvedValue(respuesta(503, { detail: "x" }, { "Retry-After": "60" }));
    const e = await falla();
    expect(e.tipo).toBe("cuota");
    expect(e.message).toBe("Hay muchas consultas en este momento. Espera un minuto e intenta de nuevo.");
  });

  it("503 sin Retry-After es servicio no disponible", async () => {
    fetchSimulado.mockResolvedValue(respuesta(503, { detail: "x" }));
    const e = await falla();
    expect(e.tipo).toBe("no_disponible");
    expect(e.message).toBe("El asistente no está disponible en este momento. Intenta de nuevo en unos minutos.");
  });

  it.each([500, 502, 504])("%i es error interno", async (estado) => {
    fetchSimulado.mockResolvedValue(respuesta(estado, { detail: "Error interno del servidor" }));
    const e = await falla();
    expect(e.tipo).toBe("interno");
    expect(e.message).toBe("Ocurrió un error inesperado. Intenta de nuevo.");
  });

  it("otros códigos no esperados también son error interno", async () => {
    fetchSimulado.mockResolvedValue(respuesta(404));
    expect((await falla()).tipo).toBe("interno");
  });

  it("422 es validación", async () => {
    fetchSimulado.mockResolvedValue(respuesta(422, { detail: [] }));
    const e = await falla();
    expect(e.tipo).toBe("validacion");
    expect(e.message).toContain("entre 3 y 1000 caracteres");
  });

  it("una respuesta 200 con cuerpo inválido es error interno", async () => {
    fetchSimulado.mockResolvedValue(new Response("no es json", { status: 200 }));
    expect((await falla()).tipo).toBe("interno");
  });

  it("la red caída es error de red", async () => {
    fetchSimulado.mockRejectedValue(new TypeError("Failed to fetch"));
    const e = await falla();
    expect(e.tipo).toBe("red");
    expect(e.message).toBe("No pudimos conectar con el asistente. Revisa tu conexión e intenta de nuevo.");
  });

  it("cancela a los 90 s y lo informa como tiempo agotado", async () => {
    vi.useFakeTimers();
    fetchSimulado.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_res, rej) => {
          init.signal?.addEventListener("abort", () => rej(new DOMException("abortado", "AbortError")));
        }),
    );
    const promesa = falla();
    await vi.advanceTimersByTimeAsync(89_999);
    expect(fetchSimulado.mock.calls[0][1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const e = await promesa;
    expect(e.tipo).toBe("tiempo");
    expect(e.message).toBe("El asistente tardó demasiado en responder. Intenta de nuevo.");
  });
});

describe("despertarBackend", () => {
  it("hace GET a /health", async () => {
    fetchSimulado.mockResolvedValue(respuesta(200));
    await despertarBackend();
    expect(fetchSimulado.mock.calls[0][0]).toBe(`${API_URL}/health`);
  });

  it("nunca lanza error aunque falle", async () => {
    fetchSimulado.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(despertarBackend()).resolves.toBeUndefined();
  });
});
