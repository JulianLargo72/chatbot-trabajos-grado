import type { RespuestaChat } from "./tipos";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// Cliente mínimo de la fase 1; el manejo de errores y el timeout llegan con HU12
export async function enviarPregunta(pregunta: string): Promise<RespuestaChat> {
  const res = await fetch(`${API_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pregunta }),
  });
  if (!res.ok) throw new Error(`Error ${res.status}`);
  return (await res.json()) as RespuestaChat;
}
