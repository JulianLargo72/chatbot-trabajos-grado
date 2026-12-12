/** Pantalla táctil como puntero principal: ahí Enter hace salto de línea y enviar cierra el teclado. */
export function esTactil(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
}
