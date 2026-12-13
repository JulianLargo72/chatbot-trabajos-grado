// El lector de pantalla lee tal cual lo que hay en la región viva: con el markdown de la respuesta
// diría «asterisco asterisco Introducción». Esto deja solo el texto, sin símbolos de formato.
export function aTextoPlano(markdown: string): string {
  return markdown
    .replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1") // bloques de código
    .replace(/`([^`]+)`/g, "$1") // código en línea
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1") // imágenes: su texto alternativo
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // enlaces: solo el texto
    .replace(/^\s{0,3}#{1,6}\s+/gm, "") // títulos
    .replace(/^\s{0,3}>\s?/gm, "") // citas
    .replace(/^\s*[-*+]\s+/gm, "") // viñetas
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2") // negrita
    .replace(/(?<![\w*])\*(?=\S)([^*\n]*?\S)\*(?![\w*])/g, "$1") // cursiva con *
    .replace(/(?<![\w_])_(?=\S)([^_\n]*?\S)_(?![\w_])/g, "$1") // cursiva con _
    .replace(/\s+/g, " ")
    .trim();
}
