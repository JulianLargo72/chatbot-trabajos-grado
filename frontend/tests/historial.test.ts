import { describe, expect, it } from "vitest";
import { borrarHistorial, guardarHistorial, leerHistorial } from "@/lib/historial";
import type { MensajeAsistente, MensajeChat } from "@/lib/tipos";

const conversacion: MensajeChat[] = [
  { id: "1", rol: "usuario", texto: "¿Cuál es la extensión del resumen?" },
  { id: "2", rol: "asistente", texto: "- 250 palabras", tipo: "respondida", fuentes: [] },
];

describe("historial", () => {
  it("empieza vacío cuando no hay datos", () => {
    expect(leerHistorial()).toEqual([]);
  });

  it("guarda y recupera la conversación", () => {
    guardarHistorial(conversacion);
    expect(leerHistorial()).toEqual(conversacion);
  });

  it("empieza vacío si el JSON está corrupto", () => {
    sessionStorage.setItem("historial-chat", "{no es json");
    expect(leerHistorial()).toEqual([]);
  });

  it("empieza vacío si el contenido no tiene la forma esperada", () => {
    sessionStorage.setItem("historial-chat", JSON.stringify({ a: 1 }));
    expect(leerHistorial()).toEqual([]);
    sessionStorage.setItem("historial-chat", JSON.stringify([{ id: 1, rol: "otro" }]));
    expect(leerHistorial()).toEqual([]);
  });

  it("conserva la valoración y descarta un historial con una valoración inválida", () => {
    const calificada: MensajeChat[] = [
      conversacion[0],
      { ...(conversacion[1] as MensajeAsistente), valoracion: "util" },
    ];
    guardarHistorial(calificada);
    expect(leerHistorial()).toEqual(calificada);
    sessionStorage.setItem(
      "historial-chat",
      JSON.stringify([conversacion[0], { ...conversacion[1], valoracion: "quizá" }]),
    );
    expect(leerHistorial()).toEqual([]);
  });

  it("borra el historial", () => {
    guardarHistorial(conversacion);
    borrarHistorial();
    expect(leerHistorial()).toEqual([]);
  });

  it("no falla si el almacenamiento lanza al guardar", () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error("cuota");
    };
    try {
      expect(() => guardarHistorial(conversacion)).not.toThrow();
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});
