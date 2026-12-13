import type { MensajeChat } from "./tipos";

const CLAVE = "historial-chat";

// Validación mínima: un dato viejo o manipulado no debe romper la pantalla
function esMensaje(dato: unknown): dato is MensajeChat {
  if (typeof dato !== "object" || dato === null) return false;
  const m = dato as Record<string, unknown>;
  if (typeof m.id !== "string" || typeof m.texto !== "string") return false;
  if (m.rol === "usuario") return true;
  if (m.rol !== "asistente" || typeof m.tipo !== "string" || !Array.isArray(m.fuentes)) return false;
  return m.valoracion === undefined || m.valoracion === "util" || m.valoracion === "no_util";
}

export function leerHistorial(): MensajeChat[] {
  try {
    const crudo = sessionStorage.getItem(CLAVE);
    if (!crudo) return [];
    const dato: unknown = JSON.parse(crudo);
    return Array.isArray(dato) && dato.every(esMensaje) ? dato : [];
  } catch {
    return [];
  }
}

export function guardarHistorial(mensajes: MensajeChat[]): void {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify(mensajes));
  } catch {
    // Sin almacenamiento disponible: la conversación sigue en memoria
  }
}

export function borrarHistorial(): void {
  try {
    sessionStorage.removeItem(CLAVE);
  } catch {
    // Nada que borrar
  }
}
