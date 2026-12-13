import { API_URL } from "./api";
import type { ListaCalificaciones, ResultadoIngesta, TipoRespuesta } from "./tipos";

export type TipoErrorAdmin = "clave" | "limite" | "deshabilitado" | "ocupado" | "red" | "tiempo" | "interno";

const MENSAJES: Record<TipoErrorAdmin, string> = {
  clave: "La clave no es correcta.",
  limite: "Hubo demasiadas peticiones seguidas. Espera un minuto e intenta de nuevo.",
  deshabilitado: "El servidor no puede atender esto ahora. Revisa que la administración esté habilitada.",
  ocupado: "Ya hay una reindexación en curso. Intenta de nuevo cuando termine.",
  red: "No pudimos conectar con el servidor. Revisa tu conexión e intenta de nuevo.",
  tiempo: "El servidor tardó demasiado en responder. Intenta de nuevo.",
  interno: "Ocurrió un error inesperado. Intenta de nuevo.",
};

// Reindexar llama a Gemini y puede tardar más que una consulta; el arranque en frío suma ~60 s
const TIMEOUT_MS = 120_000;

export class ErrorAdmin extends Error {
  constructor(public readonly tipo: TipoErrorAdmin) {
    super(MENSAJES[tipo]);
    this.name = "ErrorAdmin";
  }
}

const TIPOS: readonly TipoRespuesta[] = ["respondida", "sin_informacion", "fuera_de_dominio"];

const esObjeto = (dato: unknown): dato is Record<string, unknown> =>
  typeof dato === "object" && dato !== null;

function esFuente(dato: unknown): boolean {
  return (
    esObjeto(dato) &&
    typeof dato.documento === "string" &&
    typeof dato.nombre === "string" &&
    typeof dato.pagina === "string" &&
    typeof dato.puntaje === "number"
  );
}

function esCalificacion(dato: unknown): boolean {
  return (
    esObjeto(dato) &&
    typeof dato.id === "number" &&
    typeof dato.creada_en === "string" &&
    typeof dato.pregunta === "string" &&
    typeof dato.respuesta === "string" &&
    TIPOS.includes(dato.tipo as TipoRespuesta) &&
    typeof dato.util === "boolean" &&
    Array.isArray(dato.fuentes) &&
    dato.fuentes.every(esFuente)
  );
}

/** Confirma la forma de la lista antes de mostrarla: no se confía en el JSON a ciegas. */
export function esListaCalificaciones(dato: unknown): dato is ListaCalificaciones {
  if (!esObjeto(dato) || !esObjeto(dato.resumen)) return false;
  const { total, utiles, no_utiles } = dato.resumen;
  return (
    typeof total === "number" &&
    typeof utiles === "number" &&
    typeof no_utiles === "number" &&
    Array.isArray(dato.calificaciones) &&
    dato.calificaciones.every(esCalificacion)
  );
}

export function esResultadoIngesta(dato: unknown): dato is ResultadoIngesta {
  return (
    esObjeto(dato) &&
    typeof dato.documentos === "number" &&
    typeof dato.paginas === "number" &&
    typeof dato.fragmentos === "number" &&
    typeof dato.vectores === "number" &&
    typeof dato.verificacion_ok === "boolean" &&
    typeof dato.segundos === "number"
  );
}

function tipoPorEstado(estado: number): TipoErrorAdmin {
  if (estado === 401) return "clave";
  if (estado === 429) return "limite";
  if (estado === 503) return "deshabilitado";
  if (estado === 409) return "ocupado";
  return "interno";
}

/**
 * La clave viaja solo en la cabecera `X-Admin-Key` (nunca en la URL, para que no quede en
 * historiales ni registros) y no se guarda en ningún almacenamiento del navegador.
 */
async function pedir<T>(
  ruta: string,
  clave: string,
  validar: (dato: unknown) => dato is T,
  metodo: "GET" | "POST" = "GET",
  cancelar?: AbortSignal,
): Promise<T> {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIMEOUT_MS);
  const alCancelar = () => control.abort();
  if (cancelar?.aborted) alCancelar();
  cancelar?.addEventListener("abort", alCancelar);
  try {
    const res = await fetch(`${API_URL}${ruta}`, {
      method: metodo,
      headers: { "X-Admin-Key": clave },
      credentials: "omit",
      signal: control.signal,
    });
    if (!res.ok) throw new ErrorAdmin(tipoPorEstado(res.status));
    const dato: unknown = await res.json().catch(() => null);
    if (!validar(dato)) throw new ErrorAdmin("interno");
    return dato;
  } catch (e) {
    if (e instanceof ErrorAdmin) throw e;
    // Cancelación voluntaria (cerrar sesión o salir de la página): no es un error del servidor
    if (cancelar?.aborted) throw new DOMException("Cancelada", "AbortError");
    throw new ErrorAdmin(control.signal.aborted ? "tiempo" : "red");
  } finally {
    clearTimeout(temporizador);
    cancelar?.removeEventListener("abort", alCancelar);
  }
}

export const LIMITE_PAGINA = 50;

/** Las calificaciones más recientes primero. También sirve para comprobar la clave al entrar. */
export function consultarCalificaciones(
  clave: string,
  desplazamiento = 0,
  cancelar?: AbortSignal,
): Promise<ListaCalificaciones> {
  const consulta = new URLSearchParams({
    limite: String(LIMITE_PAGINA),
    desplazamiento: String(desplazamiento),
  });
  return pedir(`/api/admin/calificaciones?${consulta}`, clave, esListaCalificaciones, "GET", cancelar);
}

/** Reindexación incremental: solo procesa los PDF nuevos o modificados. */
export function reindexar(clave: string, cancelar?: AbortSignal): Promise<ResultadoIngesta> {
  return pedir("/api/admin/ingest", clave, esResultadoIngesta, "POST", cancelar);
}
