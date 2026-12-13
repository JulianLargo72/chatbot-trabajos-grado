// Los enlaces de una respuesta los escribe el modelo: una pregunta maliciosa podría hacer que ponga uno
// engañoso. Solo se pueden abrir los del dominio de la institución.
const DOMINIO_CONFIABLE = "poli.edu.co";

/** Solo https y solo `poli.edu.co` o sus subdominios (no `poli.edu.co.otro.com` ni `evilpoli.edu.co`). */
export function esEnlaceConfiable(href: string | undefined): boolean {
  if (!href) return false;
  try {
    const url = new URL(href);
    return (
      url.protocol === "https:" &&
      (url.hostname === DOMINIO_CONFIABLE || url.hostname.endsWith(`.${DOMINIO_CONFIABLE}`))
    );
  } catch {
    return false;
  }
}
