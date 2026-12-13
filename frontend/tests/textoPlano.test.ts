import { describe, expect, it } from "vitest";
import { aTextoPlano } from "@/lib/textoPlano";

describe("aTextoPlano", () => {
  it.each([
    ["**Introducción:** resume el problema", "Introducción: resume el problema"],
    ["__Metodología__ y *fases* o _etapas_", "Metodología y fases o etapas"],
    ["# Título\n## Subtítulo\ntexto", "Título Subtítulo texto"],
    ["- uno\n* dos\n+ tres", "uno dos tres"],
    ["1. Introducción\n2. Metodología", "1. Introducción 2. Metodología"],
    ["> cita importante", "cita importante"],
    ["usa `código` aquí", "usa código aquí"],
    ["```\nlinea 1\nlinea 2\n```", "linea 1 linea 2"],
    ["mira [el formato](https://poli.edu.co/x) y ![logo](a.png)", "mira el formato y logo"],
  ])("quita el formato de %j", (entrada, esperado) => {
    expect(aTextoPlano(entrada)).toBe(esperado);
  });

  it("no toca asteriscos ni guiones bajos que no son formato", () => {
    expect(aTextoPlano("2 * 3 = 6 y mi_variable_x")).toBe("2 * 3 = 6 y mi_variable_x");
  });

  it("deja el texto simple igual, sin espacios sobrantes", () => {
    expect(aTextoPlano("  El resumen\n\n  tiene 300 palabras.  ")).toBe("El resumen tiene 300 palabras.");
  });
});
