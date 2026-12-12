import type { RespuestaChat } from "./tipos";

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

// El mensaje ya está redactado para el estudiante: la interfaz solo lo muestra
export class ErrorApi extends Error {
  constructor(public readonly tipo: TipoError) {
    super(MENSAJES[tipo]);
    this.name = "ErrorApi";
  }
}

function tipoPorEstado(res: Response): TipoError {
  if (res.status === 503) return res.headers.has("Retry-After") ? "cuota" : "no_disponible";
  if (res.status === 422) return "validacion";
  // Si algún proxy devuelve 429 en vez de 503, sigue siendo cuota agotada
  if (res.status === 429) return "cuota";
  return "interno";
}

// `cancelar` es la cancelación voluntaria del usuario (distinta del tiempo agotado)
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
    try {
      return (await res.json()) as RespuestaChat;
    } catch {
      throw new ErrorApi("interno");
    }
  } catch (e) {
    if (e instanceof ErrorApi) throw e;
    if (cancelar?.aborted) throw new DOMException("Cancelada", "AbortError");
    throw new ErrorApi(agotado ? "tiempo" : "red");
  } finally {
    clearTimeout(temporizador);
    cancelar?.removeEventListener("abort", alCancelar);
  }
}

// Despierta el servicio gratuito (se duerme sin uso). Si falla no se avisa: el error
// real, si lo hay, aparecerá al preguntar.
export async function despertarBackend(): Promise<void> {
  try {
    await fetch(`${API_URL}/health`);
  } catch {
    // Silencioso a propósito
  }
}
