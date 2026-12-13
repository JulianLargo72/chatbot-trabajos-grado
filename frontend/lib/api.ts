import type { Fuente, RespuestaChat, TipoRespuesta } from "./tipos";

const configurada = process.env.NEXT_PUBLIC_API_URL;
const enProduccion = process.env.NODE_ENV === "production";

// El respaldo localhost solo sirve en desarrollo; en producción avisa en vez de fallar en silencio
if (!configurada && enProduccion) {
  console.error("Falta NEXT_PUBLIC_API_URL: el frontend no sabe a qué backend conectarse.");
}

export const API_URL = configurada ?? (enProduccion ? "" : "http://localhost:8000");

// ~60 s de arranque en frío del backend + ~30 s del modelo
export const TIMEOUT_MS = 90_000;

export type TipoError = "cuota" | "no_disponible" | "interno" | "validacion" | "red" | "tiempo";

const MENSAJES: Record<TipoError, string> = {
  cuota: "Hay muchas consultas en este momento. Espera un minuto e intenta de nuevo.",
  no_disponible: "El asistente no está disponible en este momento. Intenta de nuevo en unos minutos.",
  interno: "Ocurrió un error inesperado. Intenta de nuevo.",
  validacion: "Tu pregunta debe tener entre 3 y 1000 caracteres. Revísala e intenta de nuevo.",
  red: "No pudimos conectar con el asistente. Revisa tu conexión e intenta de nuevo.",
  tiempo: "El asistente tardó demasiado en responder. Intenta de nuevo.",
};

/** El mensaje ya está redactado para el estudiante: la interfaz solo lo muestra. */
export class ErrorApi extends Error {
  constructor(public readonly tipo: TipoError) {
    super(MENSAJES[tipo]);
    this.name = "ErrorApi";
  }
}

const TIPOS: readonly TipoRespuesta[] = ["respondida", "sin_informacion", "fuera_de_dominio"];

function esFuente(dato: unknown): boolean {
  if (typeof dato !== "object" || dato === null) return false;
  const f = dato as Record<string, unknown>;
  return (
    typeof f.documento === "string" &&
    typeof f.nombre === "string" &&
    typeof f.pagina === "string" &&
    typeof f.puntaje === "number"
  );
}

/** Confirma la forma de la respuesta del servidor antes de mostrarla: no se confía en el JSON a ciegas. */
export function esRespuestaChat(dato: unknown): dato is RespuestaChat {
  if (typeof dato !== "object" || dato === null) return false;
  const r = dato as Record<string, unknown>;
  return (
    typeof r.respuesta === "string" &&
    TIPOS.includes(r.tipo as TipoRespuesta) &&
    Array.isArray(r.fuentes) &&
    r.fuentes.every(esFuente)
  );
}

function tipoPorEstado(res: Response): TipoError {
  if (res.status === 503) return res.headers.has("Retry-After") ? "cuota" : "no_disponible";
  if (res.status === 422) return "validacion";
  // Si algún proxy devuelve 429 en vez de 503, sigue siendo cuota agotada
  if (res.status === 429) return "cuota";
  return "interno";
}

/** `cancelar` es la cancelación voluntaria del usuario, distinta del tiempo agotado. */
export async function enviarPregunta(pregunta: string, cancelar?: AbortSignal): Promise<RespuestaChat> {
  const control = new AbortController();
  let agotado = false;
  const temporizador = setTimeout(() => {
    agotado = true;
    control.abort();
  }, TIMEOUT_MS);
  const alCancelar = () => control.abort();
  if (cancelar?.aborted) alCancelar();
  cancelar?.addEventListener("abort", alCancelar);

  try {
    const res = await fetch(`${API_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pregunta }),
      signal: control.signal,
    });
    if (!res.ok) throw new ErrorApi(tipoPorEstado(res));
    const dato: unknown = await res.json().catch(() => null);
    if (!esRespuestaChat(dato)) throw new ErrorApi("interno");
    return dato;
  } catch (e) {
    if (e instanceof ErrorApi) throw e;
    if (cancelar?.aborted) throw new DOMException("Cancelada", "AbortError");
    throw new ErrorApi(agotado ? "tiempo" : "red");
  } finally {
    clearTimeout(temporizador);
    cancelar?.removeEventListener("abort", alCancelar);
  }
}

export type DatosCalificacion = {
  pregunta: string;
  respuesta: string;
  fuentes: Fuente[];
  tipo: TipoRespuesta;
  util: boolean;
};

/** Envía la calificación de una respuesta (HU14). No lleva datos del estudiante. */
export async function enviarCalificacion(datos: DatosCalificacion): Promise<void> {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}/api/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(datos),
      signal: control.signal,
    });
    if (!res.ok) throw new ErrorApi(tipoPorEstado(res));
  } catch (e) {
    if (e instanceof ErrorApi) throw e;
    throw new ErrorApi(control.signal.aborted ? "tiempo" : "red");
  } finally {
    clearTimeout(temporizador);
  }
}

/** Despierta el servicio gratuito (se duerme sin uso). Si falla no avisa: el error real saldrá al preguntar. */
export async function despertarBackend(): Promise<void> {
  try {
    await fetch(`${API_URL}/health`);
  } catch {
    // Sin aviso: ver el docstring
  }
}
