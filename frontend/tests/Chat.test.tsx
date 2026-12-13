import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Chat from "@/components/Chat";
import { ErrorApi, enviarCalificacion, enviarPregunta } from "@/lib/api";
import { guardarHistorial, leerHistorial } from "@/lib/historial";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  enviarPregunta: vi.fn(),
  enviarCalificacion: vi.fn(() => Promise.resolve()),
  despertarBackend: vi.fn(() => Promise.resolve()),
}));
const enviar = vi.mocked(enviarPregunta);

beforeEach(() => {
  enviar.mockReset();
});

async function preguntar(texto: string) {
  await userEvent.type(screen.getByRole("textbox", { name: /pregunta/i }), `${texto}{Enter}`);
}

describe("Chat", () => {
  it("anuncia la respuesta al lector de pantalla sin los símbolos del markdown", async () => {
    enviar.mockResolvedValue({
      respuesta: "**Introducción:** resume el problema\n- *Objetivos*",
      fuentes: [],
      tipo: "respondida",
    });
    render(<Chat />);
    await preguntar("¿Qué secciones tiene?");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/^Introducción: resume el problema Objetivos$/),
    );
  });

  it("permite calificar una respuesta con su pregunta, la anuncia y la conserva en el historial", async () => {
    enviar.mockResolvedValue({ respuesta: "250 palabras", fuentes: [], tipo: "respondida" });
    render(<Chat />);
    await preguntar("¿Cuánto mide el resumen?");
    await userEvent.click(await screen.findByRole("button", { name: "Útil" }));
    expect(enviarCalificacion).toHaveBeenCalledWith({
      pregunta: "¿Cuánto mide el resumen?",
      respuesta: "250 palabras",
      fuentes: [],
      tipo: "respondida",
      util: true,
    });
    expect(await screen.findByText(/Guardamos la pregunta y la respuesta/)).toBeInTheDocument();
    // El agradecimiento recibe el foco: no se repite en la región viva
    expect(screen.getByText(/Gracias por tu opinión/)).toHaveFocus();
    expect(screen.getByRole("status")).not.toHaveTextContent("Gracias");
    expect(leerHistorial().at(-1)).toMatchObject({ rol: "asistente", valoracion: "util" });
  });

  it("no vuelve a ofrecer calificar una respuesta ya calificada tras recargar", async () => {
    guardarHistorial([
      { id: "1", rol: "usuario", texto: "pregunta previa" },
      {
        id: "2",
        rol: "asistente",
        texto: "respuesta previa",
        tipo: "respondida",
        fuentes: [],
        valoracion: "no_util",
      },
    ]);
    render(<Chat />);
    await screen.findByText("pregunta previa");
    expect(screen.queryByRole("button", { name: "Útil" })).not.toBeInTheDocument();
  });

  it("muestra el estado vacío al empezar", () => {
    render(<Chat />);
    expect(screen.getByRole("button", { name: /extensión máxima del resumen/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /nueva conversación/i })).not.toBeInTheDocument();
  });

  it("conserva el nombre del encabezado y el placeholder corto", () => {
    render(<Chat />);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Politécnico Grancolombiano Asistente de trabajos de grado",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Politécnico Grancolombiano" })).toHaveAttribute(
      "src",
      "/logo-politecnico-grancolombiano.png",
    );
    expect(screen.getByPlaceholderText("Escribe tu pregunta")).toBeInTheDocument();
  });

  it("agrega la pregunta y la respuesta al historial", async () => {
    enviar.mockResolvedValue({ respuesta: "- 250 palabras", fuentes: [], tipo: "respondida" });
    render(<Chat />);
    await preguntar("¿Cuánto mide el resumen?");
    expect(screen.getByText("¿Cuánto mide el resumen?")).toBeInTheDocument();
    expect(await screen.findByText("250 palabras", { selector: "li" })).toBeInTheDocument();
    expect(enviar).toHaveBeenCalledWith("¿Cuánto mide el resumen?", expect.any(AbortSignal));
    expect(leerHistorial()).toHaveLength(2);
  });

  it("envía la pregunta de ejemplo al pulsarla", async () => {
    enviar.mockResolvedValue({ respuesta: "Respuesta", fuentes: [], tipo: "respondida" });
    render(<Chat />);
    await userEvent.click(screen.getByRole("button", { name: /qué secciones tiene el anteproyecto/i }));
    expect(enviar).toHaveBeenCalledWith("¿Qué secciones tiene el anteproyecto?", expect.any(AbortSignal));
    expect(await screen.findByText("Respuesta", { selector: "p:not([role])" })).toBeInTheDocument();
  });

  it("mientras espera, el botón es Detener y vuelve a Enviar al responder", async () => {
    let resolver!: (v: Awaited<ReturnType<typeof enviarPregunta>>) => void;
    enviar.mockReturnValue(new Promise((r) => (resolver = r)));
    render(<Chat />);
    await preguntar("una pregunta");
    expect(screen.getByRole("button", { name: "Detener" })).toBeInTheDocument();
    resolver({ respuesta: "ok", fuentes: [], tipo: "respondida" });
    expect(await screen.findByRole("button", { name: "Enviar" })).toBeInTheDocument();
  });

  it("el hilo es una región con nombre, no es una región viva y hay una sola región de estado", () => {
    render(<Chat />);
    const hilo = screen.getByRole("region", { name: "Conversación" });
    expect(hilo).not.toHaveAttribute("aria-live");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("no anuncia el historial restaurado de la sesión", async () => {
    guardarHistorial([
      { id: "1", rol: "usuario", texto: "pregunta previa" },
      { id: "2", rol: "asistente", texto: "respuesta previa", tipo: "respondida", fuentes: [] },
    ]);
    render(<Chat />);
    await screen.findByText("pregunta previa");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  describe("foco", () => {
    const caja = () => screen.getByRole("textbox", { name: /pregunta/i });

    it("vuelve a la caja tras enviar con el botón", async () => {
      enviar.mockResolvedValue({ respuesta: "ok", fuentes: [], tipo: "respondida" });
      render(<Chat />);
      await userEvent.type(caja(), "una pregunta");
      await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
      expect(caja()).toHaveFocus();
    });

    it("vuelve a la caja al elegir un ejemplo", async () => {
      enviar.mockResolvedValue({ respuesta: "ok", fuentes: [], tipo: "respondida" });
      render(<Chat />);
      await userEvent.click(screen.getByRole("button", { name: /extensión máxima del resumen/i }));
      expect(caja()).toHaveFocus();
    });

    it("vuelve a la caja al pulsar Reintentar", async () => {
      enviar.mockRejectedValueOnce(new ErrorApi("red")).mockResolvedValue({
        respuesta: "ok",
        fuentes: [],
        tipo: "respondida",
      });
      render(<Chat />);
      await preguntar("una pregunta");
      await userEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
      expect(caja()).toHaveFocus();
    });

    it("vuelve a la caja en Nueva conversación", async () => {
      guardarHistorial([
        { id: "1", rol: "usuario", texto: "pregunta previa" },
        { id: "2", rol: "asistente", texto: "respuesta previa", tipo: "respondida", fuentes: [] },
      ]);
      render(<Chat />);
      await userEvent.click(await screen.findByRole("button", { name: /nueva conversación/i }));
      expect(caja()).toHaveFocus();
    });
  });

  it("recupera la conversación guardada de la sesión", async () => {
    guardarHistorial([
      { id: "1", rol: "usuario", texto: "pregunta previa" },
      { id: "2", rol: "asistente", texto: "respuesta previa", tipo: "respondida", fuentes: [] },
    ]);
    render(<Chat />);
    expect(await screen.findByText("pregunta previa")).toBeInTheDocument();
    expect(screen.getByText("respuesta previa")).toBeInTheDocument();
  });

  it("Nueva conversación limpia el historial", async () => {
    guardarHistorial([{ id: "1", rol: "usuario", texto: "pregunta previa" }]);
    render(<Chat />);
    await userEvent.click(await screen.findByRole("button", { name: /nueva conversación/i }));
    expect(screen.queryByText("pregunta previa")).not.toBeInTheDocument();
    expect(leerHistorial()).toEqual([]);
    expect(screen.getByRole("button", { name: /extensión máxima del resumen/i })).toBeInTheDocument();
  });

  describe("desplazamiento", () => {
    it("en el estado vacío solo lo deja arriba", () => {
      const espia = vi.spyOn(Element.prototype, "scrollTo");
      render(<Chat />);
      expect(espia.mock.calls.every(([o]) => (o as ScrollToOptions).top === 0)).toBe(true);
      espia.mockRestore();
    });

    it("desplaza solo `main`: al final con la carga y al inicio del mensaje cuando llega la respuesta", async () => {
      const espia = vi.spyOn(Element.prototype, "scrollTo");
      let resolver!: (v: Awaited<ReturnType<typeof enviarPregunta>>) => void;
      enviar.mockReturnValue(new Promise((r) => (resolver = r)));
      render(<Chat />);
      await preguntar("una pregunta");
      expect(espia).toHaveBeenCalled();
      expect(espia.mock.contexts.at(-1)).toBe(screen.getByRole("main"));
      resolver({ respuesta: "ok", fuentes: [], tipo: "respondida" });
      await screen.findByText("ok", { selector: "p:not([role])" });
      expect(espia.mock.contexts.at(-1)).toBe(screen.getByRole("main"));
      espia.mockRestore();
    });
  });

  it("Nueva conversación devuelve main al inicio", async () => {
    guardarHistorial([
      { id: "1", rol: "usuario", texto: "pregunta previa" },
      { id: "2", rol: "asistente", texto: "respuesta previa", tipo: "respondida", fuentes: [] },
    ]);
    render(<Chat />);
    const principal = screen.getByRole("main");
    await screen.findByText("respuesta previa");
    principal.scrollTop = 300;
    await userEvent.click(screen.getByRole("button", { name: /nueva conversación/i }));
    expect(principal.scrollTop).toBe(0);
  });

  describe("detener", () => {
    it("Detener cancela la consulta y ofrece reintentarla sin duplicar la pregunta", async () => {
      let senal!: AbortSignal;
      enviar.mockImplementationOnce((_p, s) => {
        senal = s as AbortSignal;
        return new Promise((_res, rej) =>
          s?.addEventListener("abort", () => rej(new DOMException("Cancelada", "AbortError"))),
        );
      });
      render(<Chat />);
      await preguntar("una pregunta");
      await userEvent.click(screen.getByRole("button", { name: "Detener" }));
      expect(senal.aborted).toBe(true);
      expect(await screen.findAllByText("Detuviste la consulta. Puedes reintentarla.")).toHaveLength(2);
      expect(screen.getByRole("button", { name: "Enviar" })).toBeInTheDocument();
      enviar.mockResolvedValue({ respuesta: "ya", fuentes: [], tipo: "respondida" });
      await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(enviar.mock.calls[1][0]).toBe("una pregunta");
      expect(await screen.findByText("ya", { selector: "p:not([role])" })).toBeInTheDocument();
      expect(screen.getAllByText("una pregunta")).toHaveLength(1);
    });
  });

  describe("pantalla táctil", () => {
    beforeEach(() => {
      vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)" }));
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("al enviar con el botón el teclado se cierra: la caja pierde el foco y pasa a la conversación", async () => {
      enviar.mockResolvedValue({ respuesta: "ok", fuentes: [], tipo: "respondida" });
      render(<Chat />);
      const caja = screen.getByRole("textbox", { name: /pregunta/i });
      await userEvent.type(caja, "una pregunta");
      await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
      expect(caja).not.toHaveFocus();
      expect(screen.getByRole("region", { name: "Conversación" })).toHaveFocus();
    });

    it("al elegir un ejemplo no abre el teclado", async () => {
      enviar.mockResolvedValue({ respuesta: "ok", fuentes: [], tipo: "respondida" });
      render(<Chat />);
      await userEvent.click(screen.getByRole("button", { name: /extensión máxima del resumen/i }));
      expect(screen.getByRole("textbox", { name: /pregunta/i })).not.toHaveFocus();
    });
  });

  describe("pregunta sin respuesta", () => {
    const huerfano = () =>
      guardarHistorial([
        { id: "1", rol: "asistente", texto: "previa", tipo: "respondida", fuentes: [] },
        { id: "2", rol: "usuario", texto: "pregunta colgada" },
      ]);

    it("al restaurar un historial que termina en el usuario ofrece reintentar", async () => {
      huerfano();
      render(<Chat />);
      // Visible en el hilo y repetido en la región viva
      expect(await screen.findAllByText("Tu última pregunta no alcanzó a responderse.")).toHaveLength(2);
      enviar.mockResolvedValue({ respuesta: "ya", fuentes: [], tipo: "respondida" });
      await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(enviar.mock.calls[0][0]).toBe("pregunta colgada");
      expect(await screen.findByText("ya", { selector: "p:not([role])" })).toBeInTheDocument();
      expect(screen.getAllByText("pregunta colgada")).toHaveLength(1);
    });

    it("una pregunta nueva descarta la que quedó sin respuesta", async () => {
      huerfano();
      render(<Chat />);
      await screen.findByText("pregunta colgada");
      enviar.mockResolvedValue({ respuesta: "ok", fuentes: [], tipo: "respondida" });
      await preguntar("otra pregunta");
      await screen.findByText("ok", { selector: "p:not([role])" });
      expect(screen.queryByText("pregunta colgada")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
      expect(leerHistorial().map((m) => m.texto)).toEqual(["previa", "otra pregunta", "ok"]);
    });
  });

  describe("cancelación", () => {
    function colgada() {
      let senal!: AbortSignal;
      enviar.mockImplementation((_p, s) => {
        senal = s as AbortSignal;
        return new Promise((_res, rej) =>
          s?.addEventListener("abort", () => rej(new DOMException("Cancelada", "AbortError"))),
        );
      });
      return () => senal;
    }

    it("Nueva conversación cancela la consulta en curso sin mostrar error", async () => {
      const senal = colgada();
      render(<Chat />);
      await preguntar("una pregunta");
      await userEvent.click(screen.getByRole("button", { name: /nueva conversación/i }));
      expect(senal().aborted).toBe(true);
      await waitFor(() => expect(screen.queryByText(/Buscando en los formatos/)).not.toBeInTheDocument());
      expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });

    it("al desmontar cancela la consulta en curso", async () => {
      const senal = colgada();
      const { unmount } = render(<Chat />);
      await preguntar("una pregunta");
      unmount();
      expect(senal().aborted).toBe(true);
    });
  });
});
