import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Cargando from "@/components/Cargando";
import ErrorMensaje from "@/components/ErrorMensaje";
import Chat from "@/components/Chat";
import { ErrorApi, despertarBackend, enviarPregunta } from "@/lib/api";
import { leerHistorial } from "@/lib/historial";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  enviarPregunta: vi.fn(),
  despertarBackend: vi.fn(() => Promise.resolve()),
}));
const enviar = vi.mocked(enviarPregunta);
const despertar = vi.mocked(despertarBackend);

const aviso = /Estamos activando el asistente\. La primera consulta puede tardar hasta un minuto y medio\./;
const reintentar = () => screen.queryByRole("button", { name: "Reintentar" });
// La única región viva de la pantalla, fuera del hilo
const region = () => screen.getByRole("status");

describe("Cargando", () => {
  it("muestra el texto de espera sin ser una región viva propia", () => {
    render(<Cargando lento={false} />);
    expect(screen.getByText(/Buscando en los formatos/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByText(aviso)).not.toBeInTheDocument();
  });

  it("agrega el aviso de arranque cuando está lento", () => {
    render(<Cargando lento />);
    expect(screen.getByText(aviso)).toBeInTheDocument();
  });
});

describe("ErrorMensaje", () => {
  it("muestra el mensaje sin ser una alerta y reintenta al pulsar el botón", async () => {
    const onReintentar = vi.fn();
    render(<ErrorMensaje mensaje="Algo falló." onReintentar={onReintentar} />);
    expect(screen.getByText("Algo falló.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onReintentar).toHaveBeenCalledOnce();
  });
});

describe("Chat: estados de carga y error", () => {
  beforeEach(() => {
    enviar.mockReset();
    despertar.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  async function preguntar(texto: string) {
    await userEvent.type(screen.getByRole("textbox", { name: /pregunta/i }), `${texto}{Enter}`);
  }

  it("muestra el indicador de carga mientras espera y lo quita al responder", async () => {
    let resolver!: (v: Awaited<ReturnType<typeof enviarPregunta>>) => void;
    enviar.mockReturnValue(new Promise((r) => (resolver = r)));
    render(<Chat />);
    await preguntar("una pregunta");
    expect(screen.getAllByText(/Buscando en los formatos/)).toHaveLength(2); // burbuja + región viva
    expect(region()).toHaveTextContent("Buscando en los formatos…");
    await act(async () => resolver({ respuesta: "listo", fuentes: [], tipo: "respondida" }));
    expect(screen.queryByText(/Buscando en los formatos/)).not.toBeInTheDocument();
    expect(screen.getByText("listo", { selector: "p:not([role])" })).toBeInTheDocument();
  });

  it("anuncia el texto de la respuesta al llegar", async () => {
    enviar.mockResolvedValue({ respuesta: "Son 250 palabras", fuentes: [], tipo: "respondida" });
    render(<Chat />);
    await preguntar("una pregunta");
    await waitFor(() => expect(region()).toHaveTextContent("Son 250 palabras"));
  });

  it("muestra el aviso de arranque tras 8 s sin respuesta, también en la región viva", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    enviar.mockReturnValue(new Promise(() => {}));
    render(<Chat />);
    await preguntar("una pregunta");
    expect(region()).not.toHaveTextContent("Estamos activando");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8_000);
    });
    expect(screen.getAllByText(aviso, { exact: false }).length).toBeGreaterThan(0);
    expect(region()).toHaveTextContent("Estamos activando el asistente");
  });

  it("muestra el error en el hilo y Reintentar reenvía la misma pregunta sin duplicarla", async () => {
    enviar
      .mockRejectedValueOnce(new ErrorApi("red"))
      .mockResolvedValueOnce({ respuesta: "ahora sí", fuentes: [], tipo: "respondida" });
    render(<Chat />);
    await preguntar("¿Cuánto mide el resumen?");
    await waitFor(() => expect(region()).toHaveTextContent("No pudimos conectar con el asistente"));
    // La pregunta queda en el historial
    expect(screen.getAllByText("¿Cuánto mide el resumen?")).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("ahora sí", { selector: "p:not([role])" })).toBeInTheDocument();
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(enviar.mock.calls[1][0]).toBe("¿Cuánto mide el resumen?");
    expect(reintentar()).not.toBeInTheDocument();
    expect(screen.getAllByText("¿Cuánto mide el resumen?")).toHaveLength(1);
  });

  it("conserva el historial previo al fallar", async () => {
    enviar
      .mockResolvedValueOnce({ respuesta: "primera respuesta", fuentes: [], tipo: "respondida" })
      .mockRejectedValueOnce(new ErrorApi("cuota"));
    render(<Chat />);
    await preguntar("primera");
    await screen.findByText("primera respuesta", { selector: "p:not([role])" });
    await preguntar("segunda");
    await waitFor(() => expect(region()).toHaveTextContent("Hay muchas consultas"));
    expect(screen.getByText("primera respuesta", { selector: "p:not([role])" })).toBeInTheDocument();
  });

  it("no guarda el error en la sesión: al recargar solo quedan los mensajes reales", async () => {
    enviar.mockRejectedValue(new ErrorApi("interno"));
    render(<Chat />);
    await preguntar("una pregunta");
    await screen.findByRole("button", { name: "Reintentar" });
    expect(leerHistorial()).toEqual([expect.objectContaining({ rol: "usuario", texto: "una pregunta" })]);
  });

  it("un error no previsto se muestra con el mensaje genérico", async () => {
    enviar.mockRejectedValue(new Error("boom"));
    render(<Chat />);
    await preguntar("una pregunta");
    await waitFor(() => expect(region()).toHaveTextContent("Ocurrió un error inesperado"));
  });

  it("al empezar una conversación nueva desaparece el error", async () => {
    enviar.mockRejectedValue(new ErrorApi("red"));
    render(<Chat />);
    await preguntar("una pregunta");
    await screen.findByRole("button", { name: "Reintentar" });
    await userEvent.click(screen.getByRole("button", { name: /nueva conversación/i }));
    expect(reintentar()).not.toBeInTheDocument();
    expect(region()).toBeEmptyDOMElement();
  });

  it("despierta el backend al montar sin bloquear ni mostrar error si falla", async () => {
    despertar.mockRejectedValueOnce(new Error("sin red"));
    render(<Chat />);
    expect(despertar).toHaveBeenCalledOnce();
    expect(reintentar()).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /pregunta/i })).toBeEnabled();
  });
});
