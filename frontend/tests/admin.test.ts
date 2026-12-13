import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_URL } from "@/lib/api";
import {
  ErrorAdmin,
  consultarCalificaciones,
  esListaCalificaciones,
  esResultadoIngesta,
  reindexar,
} from "@/lib/admin";

const lista = {
  resumen: { total: 1, utiles: 1, no_utiles: 0 },
  calificaciones: [
    {
      id: 1,
      creada_en: "2026-12-12T10:00:00+00:00",
      pregunta: "¿Cuánto mide el resumen?",
      respuesta: "300 palabras",
      fuentes: [{ documento: "a.pdf", nombre: "Formato", pagina: "1", puntaje: 0.7 }],
      tipo: "respondida",
      util: true,
    },
  ],
};
const ingesta = {
  documentos: 2,
  paginas: 6,
  fragmentos: 9,
  vectores: 9,
  verificacion_ok: true,
  segundos: 2.2,
};

const fetchSimulado = vi.fn();
const json = (estado: number, cuerpo: unknown = {}) =>
  new Response(JSON.stringify(cuerpo), { status: estado });

beforeEach(() => {
  fetchSimulado.mockReset();
  vi.stubGlobal("fetch", fetchSimulado);
});
afterEach(() => vi.unstubAllGlobals());

async function tipoDelError(promesa: Promise<unknown>) {
  try {
    await promesa;
  } catch (e) {
    return (e as ErrorAdmin).tipo;
  }
  throw new Error("Debía fallar");
}

describe("consultarCalificaciones", () => {
  it("envía la clave solo en la cabecera, nunca en la URL, y sin cookies", async () => {
    fetchSimulado.mockResolvedValue(json(200, lista));
    await expect(consultarCalificaciones("secreta-123", 50)).resolves.toEqual(lista);
    const [url, init] = fetchSimulado.mock.calls[0];
    expect(url).toBe(`${API_URL}/api/admin/calificaciones?limite=50&desplazamiento=50`);
    expect(String(url)).not.toContain("secreta-123");
    expect(init.headers).toEqual({ "X-Admin-Key": "secreta-123" });
    expect(init.credentials).toBe("omit");
  });

  it.each([
    [401, "clave"],
    [429, "limite"],
    [503, "deshabilitado"],
    [500, "interno"],
  ])("el estado %i es un error de tipo %s", async (estado, tipo) => {
    fetchSimulado.mockResolvedValue(json(estado));
    expect(await tipoDelError(consultarCalificaciones("x"))).toBe(tipo);
  });

  it("una respuesta con otra forma es un error interno", async () => {
    fetchSimulado.mockResolvedValue(json(200, { resumen: 1 }));
    expect(await tipoDelError(consultarCalificaciones("x"))).toBe("interno");
    fetchSimulado.mockResolvedValue(new Response("no es json", { status: 200 }));
    expect(await tipoDelError(consultarCalificaciones("x"))).toBe("interno");
  });

  it("sin conexión es un error de red", async () => {
    fetchSimulado.mockRejectedValue(new TypeError("fallo"));
    expect(await tipoDelError(consultarCalificaciones("x"))).toBe("red");
  });

  it("si se agota el tiempo es un error de tiempo", async () => {
    vi.useFakeTimers();
    fetchSimulado.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_ok, rechazar) =>
          init.signal?.addEventListener("abort", () => rechazar(new DOMException("x", "AbortError"))),
        ),
    );
    const espera = tipoDelError(consultarCalificaciones("x"));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(await espera).toBe("tiempo");
    vi.useRealTimers();
  });
});

describe("reindexar", () => {
  it("hace POST con la clave en la cabecera y devuelve el resultado", async () => {
    fetchSimulado.mockResolvedValue(json(200, ingesta));
    await expect(reindexar("secreta")).resolves.toEqual(ingesta);
    const [url, init] = fetchSimulado.mock.calls[0];
    expect(url).toBe(`${API_URL}/api/admin/ingest`);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "X-Admin-Key": "secreta" });
  });

  it("409 significa que ya hay una reindexación en curso", async () => {
    fetchSimulado.mockResolvedValue(json(409));
    expect(await tipoDelError(reindexar("x"))).toBe("ocupado");
  });
});

describe("validadores", () => {
  it("rechazan formas inesperadas", () => {
    expect(esListaCalificaciones(lista)).toBe(true);
    expect(esListaCalificaciones(null)).toBe(false);
    expect(esListaCalificaciones({ ...lista, resumen: { total: "1" } })).toBe(false);
    expect(
      esListaCalificaciones({ ...lista, calificaciones: [{ ...lista.calificaciones[0], tipo: "otro" }] }),
    ).toBe(false);
    expect(
      esListaCalificaciones({ ...lista, calificaciones: [{ ...lista.calificaciones[0], fuentes: [1] }] }),
    ).toBe(false);
    expect(esResultadoIngesta(ingesta)).toBe(true);
    expect(esResultadoIngesta({ ...ingesta, vectores: "9" })).toBe(false);
  });
});
