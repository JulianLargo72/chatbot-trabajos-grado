import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Chat from "@/components/Chat";
import { ErrorApi, enviarPregunta } from "@/lib/api";
import { guardarHistorial, leerHistorial } from "@/lib/historial";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  enviarPregunta: vi.fn(),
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
  it("muestra el estado vacío al empezar", () => {
    render(<Chat />);
    expect(screen.getByRole("button", { name: /extensión máxima del resumen/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /nueva conversación/i })).not.toBeInTheDocument();
  });

  it("agrega la pregunta y la respuesta al historial", async () => {
    enviar.mockResolvedValue({ respuesta: "- 250 palabras", fuentes: [], tipo: "respondida" });
    render(<Chat />);
    await preguntar("¿Cuánto mide el resumen?");
    expect(screen.getByText("¿Cuánto mide el resumen?")).toBeInTheDocument();
    expect(await screen.findByText("250 palabras")).toBeInTheDocument();
    expect(enviar).toHaveBeenCalledWith("¿Cuánto mide el resumen?");
    expect(leerHistorial()).toHaveLength(2);
  });

  it("envía la pregunta de ejemplo al pulsarla", async () => {
    enviar.mockResolvedValue({ respuesta: "Respuesta", fuentes: [], tipo: "respondida" });
    render(<Chat />);
    await userEvent.click(screen.getByRole("button", { name: /qué secciones tiene el anteproyecto/i }));
    expect(enviar).toHaveBeenCalledWith("¿Qué secciones tiene el anteproyecto?");
    expect(await screen.findByText("Respuesta", { selector: "p:not([role])" })).toBeInTheDocument();
  });

  it("marca el envío como no disponible mientras espera, sin perder el foco", async () => {
    let resolver!: (v: Awaited<ReturnType<typeof enviarPregunta>>) => void;
    enviar.mockReturnValue(new Promise((r) => (resolver = r)));
    render(<Chat />);
    await preguntar("una pregunta");
    expect(screen.getByRole("button", { name: "Enviar" })).toHaveAttribute("aria-disabled", "true");
    resolver({ respuesta: "ok", fuentes: [], tipo: "respondida" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Enviar" })).not.toHaveAttribute("aria-disabled"),
    );
  });

  it("el hilo no es una región viva y hay una sola región de estado", () => {
    render(<Chat />);
    const hilo = screen.getByLabelText("Conversación");
    expect(hilo).not.toHaveAttribute("aria-live");
    expect(hilo).not.toHaveAttribute("role");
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

  it("desplaza la vista al último mensaje", async () => {
    const espia = vi.spyOn(Element.prototype, "scrollIntoView");
    enviar.mockResolvedValue({ respuesta: "ok", fuentes: [], tipo: "respondida" });
    render(<Chat />);
    await preguntar("una pregunta");
    await screen.findByText("ok", { selector: "p:not([role])" });
    expect(espia).toHaveBeenCalled();
    espia.mockRestore();
  });
});
