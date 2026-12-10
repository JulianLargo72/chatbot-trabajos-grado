import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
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

describe("Cargando", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("muestra un indicador accesible", () => {
    render(<Cargando />);
    expect(screen.getByRole("status")).toHaveTextContent("Buscando en los formatos");
  });

  it("agrega el aviso de arranque después de 8 s", () => {
    render(<Cargando />);
    const aviso = /Estamos activando el asistente\. La primera consulta puede tardar hasta un minuto\./;
    expect(screen.queryByText(aviso)).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(7_999);
    });
    expect(screen.queryByText(aviso)).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText(aviso)).toBeInTheDocument();
  });
});

describe("ErrorMensaje", () => {
  it("muestra el mensaje como alerta y reintenta al pulsar el botón", async () => {
    const onReintentar = vi.fn();
    render(<ErrorMensaje mensaje="Algo falló." onReintentar={onReintentar} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Algo falló.");
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onReintentar).toHaveBeenCalledOnce();
  });
});

describe("Chat: estados de carga y error", () => {
  beforeEach(() => {
    enviar.mockReset();
    despertar.mockClear();
  });

  async function preguntar(texto: string) {
    await userEvent.type(screen.getByRole("textbox", { name: /pregunta/i }), `${texto}{Enter}`);
  }

  it("muestra el indicador de carga mientras espera y lo quita al responder", async () => {
    let resolver!: (v: Awaited<ReturnType<typeof enviarPregunta>>) => void;
    enviar.mockReturnValue(new Promise((r) => (resolver = r)));
    render(<Chat />);
    await preguntar("una pregunta");
    expect(screen.getByRole("status")).toBeInTheDocument();
    await act(async () => resolver({ respuesta: "listo", fuentes: [], tipo: "respondida" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("listo")).toBeInTheDocument();
  });

  it("muestra el aviso de arranque tras 8 s sin respuesta", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      enviar.mockReturnValue(new Promise(() => {}));
      render(<Chat />);
      await preguntar("una pregunta");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8_000);
      });
      expect(screen.getByText(/Estamos activando el asistente/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("muestra el error en el hilo y Reintentar reenvía la misma pregunta sin duplicarla", async () => {
    enviar
      .mockRejectedValueOnce(new ErrorApi("red"))
      .mockResolvedValueOnce({ respuesta: "ahora sí", fuentes: [], tipo: "respondida" });
    render(<Chat />);
    await preguntar("¿Cuánto mide el resumen?");
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos conectar con el asistente");
    // La pregunta queda en el historial
    expect(screen.getAllByText("¿Cuánto mide el resumen?")).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("ahora sí")).toBeInTheDocument();
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(enviar).toHaveBeenLastCalledWith("¿Cuánto mide el resumen?");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getAllByText("¿Cuánto mide el resumen?")).toHaveLength(1);
  });

  it("conserva el historial previo al fallar", async () => {
    enviar
      .mockResolvedValueOnce({ respuesta: "primera respuesta", fuentes: [], tipo: "respondida" })
      .mockRejectedValueOnce(new ErrorApi("cuota"));
    render(<Chat />);
    await preguntar("primera");
    await screen.findByText("primera respuesta");
    await preguntar("segunda");
    expect(await screen.findByRole("alert")).toHaveTextContent("Hay muchas consultas");
    expect(screen.getByText("primera respuesta")).toBeInTheDocument();
  });

  it("no guarda el error en la sesión: al recargar solo quedan los mensajes reales", async () => {
    enviar.mockRejectedValue(new ErrorApi("interno"));
    render(<Chat />);
    await preguntar("una pregunta");
    await screen.findByRole("alert");
    expect(leerHistorial()).toEqual([expect.objectContaining({ rol: "usuario", texto: "una pregunta" })]);
  });

  it("un error no previsto se muestra con el mensaje genérico", async () => {
    enviar.mockRejectedValue(new Error("boom"));
    render(<Chat />);
    await preguntar("una pregunta");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ocurrió un error inesperado");
  });

  it("al empezar una conversación nueva desaparece el error", async () => {
    enviar.mockRejectedValue(new ErrorApi("red"));
    render(<Chat />);
    await preguntar("una pregunta");
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: /nueva conversación/i }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("despierta el backend al montar sin bloquear ni mostrar error si falla", async () => {
    despertar.mockRejectedValueOnce(new Error("sin red"));
    render(<Chat />);
    expect(despertar).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /pregunta/i })).toBeEnabled();
  });
});
