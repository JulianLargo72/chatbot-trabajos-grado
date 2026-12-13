import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API_URL,
  ErrorApi,
  despertarBackend,
  enviarCalificacion,
  enviarPregunta,
  esRespuestaChat,
} from "@/lib/api";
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
    expect(e.message).toBe(
      "El asistente no está disponible en este momento. Intenta de nuevo en unos minutos.",
    );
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

  it.each([
    ["sin fuentes", { respuesta: "x", tipo: "respondida" }],
    ["con un tipo desconocido", { ...ok, tipo: "otra" }],
    ["con la respuesta numérica", { ...ok, respuesta: 3 }],
    ["con una fuente incompleta", { ...ok, fuentes: [{ documento: "a.pdf" }] }],
    ["que es null", null],
    ["que es una lista", []],
  ])("una respuesta 200 %s es error interno", async (_caso, cuerpo) => {
    fetchSimulado.mockResolvedValue(respuesta(200, cuerpo));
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

  it("429 también es cuota agotada", async () => {
    fetchSimulado.mockResolvedValue(respuesta(429));
    expect((await falla()).tipo).toBe("cuota");
  });

  it("una cancelación voluntaria lanza AbortError, no un ErrorApi de tiempo", async () => {
    fetchSimulado.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_res, rej) => {
          init.signal?.addEventListener("abort", () => rej(new DOMException("abortado", "AbortError")));
        }),
    );
    const control = new AbortController();
    const promesa = enviarPregunta("una pregunta", control.signal).catch((e: unknown) => e);
    control.abort();
    const e = await promesa;
    expect(e).not.toBeInstanceOf(ErrorApi);
    expect((e as DOMException).name).toBe("AbortError");
  });

  it("una señal ya cancelada ni siquiera espera al fetch", async () => {
    fetchSimulado.mockRejectedValue(new DOMException("abortado", "AbortError"));
    const control = new AbortController();
    control.abort();
    const e = await enviarPregunta("una pregunta", control.signal).catch((x: unknown) => x);
    expect((e as DOMException).name).toBe("AbortError");
    expect(fetchSimulado.mock.calls[0][1].signal.aborted).toBe(true);
  });
});

describe("API_URL", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  async function cargar(entorno: string, url?: string) {
    vi.stubEnv("NODE_ENV", entorno);
    vi.stubEnv("NEXT_PUBLIC_API_URL", url ?? "");
    if (url === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    vi.resetModules();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { API_URL } = await import("@/lib/api");
    return { API_URL, error };
  }

  it("en producción sin la variable avisa con console.error y no apunta a localhost", async () => {
    const { API_URL, error } = await cargar("production");
    expect(error).toHaveBeenCalledWith(expect.stringContaining("NEXT_PUBLIC_API_URL"));
    expect(API_URL).toBe("");
  });

  it("en producción con la variable la usa y no avisa", async () => {
    const { API_URL, error } = await cargar("production", "https://api.ejemplo.co");
    expect(error).not.toHaveBeenCalled();
    expect(API_URL).toBe("https://api.ejemplo.co");
  });

  it("en desarrollo conserva el respaldo localhost sin avisar", async () => {
    const { API_URL, error } = await cargar("development");
    expect(error).not.toHaveBeenCalled();
    expect(API_URL).toBe("http://localhost:8000");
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

describe("esRespuestaChat", () => {
  it("acepta cada tipo de respuesta válido, con y sin fuentes", () => {
    expect(esRespuestaChat(ok)).toBe(true);
    expect(esRespuestaChat({ respuesta: "x", fuentes: [], tipo: "sin_informacion" })).toBe(true);
    expect(esRespuestaChat({ respuesta: "x", fuentes: [], tipo: "fuera_de_dominio" })).toBe(true);
  });

  it("rechaza lo que no tiene la forma esperada", () => {
    expect(esRespuestaChat(undefined)).toBe(false);
    expect(esRespuestaChat("texto")).toBe(false);
    expect(esRespuestaChat({ ...ok, fuentes: [null] })).toBe(false);
    expect(esRespuestaChat({ ...ok, fuentes: [{ ...ok.fuentes[0], puntaje: "0.8" }] })).toBe(false);
  });
});

describe("enviarCalificacion", () => {
  const datos = { pregunta: "p", respuesta: "r", fuentes: [], tipo: "respondida" as const, util: true };

  it("envía la calificación por POST a /api/feedback", async () => {
    fetchSimulado.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(enviarCalificacion(datos)).resolves.toBeUndefined();
    const [url, init] = fetchSimulado.mock.calls[0];
    expect(url).toBe(`${API_URL}/api/feedback`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual(datos);
  });

  it.each([
    [429, "cuota"],
    [422, "validacion"],
    [503, "no_disponible"],
    [500, "interno"],
  ])("el estado %i es un error de tipo %s", async (estado, tipo) => {
    fetchSimulado.mockResolvedValue(respuesta(estado));
    await expect(enviarCalificacion(datos)).rejects.toMatchObject({ tipo });
  });

  it("sin conexión es un error de red y si se agota el tiempo, de tiempo", async () => {
    fetchSimulado.mockRejectedValue(new TypeError("fallo"));
    await expect(enviarCalificacion(datos)).rejects.toMatchObject({ tipo: "red" });
    vi.useFakeTimers();
    fetchSimulado.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_ok, rechazar) =>
          init.signal?.addEventListener("abort", () => rechazar(new DOMException("x", "AbortError"))),
        ),
    );
    const espera = expect(enviarCalificacion(datos)).rejects.toMatchObject({ tipo: "tiempo" });
    await vi.advanceTimersByTimeAsync(90_000);
    await espera;
  });
});
