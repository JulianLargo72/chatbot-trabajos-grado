import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Calificar from "@/components/Calificar";
import { ErrorApi, enviarCalificacion } from "@/lib/api";
import type { MensajeAsistente } from "@/lib/tipos";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  enviarCalificacion: vi.fn(),
}));
const enviar = vi.mocked(enviarCalificacion);

const mensaje: MensajeAsistente = {
  id: "a1",
  rol: "asistente",
  texto: "300 palabras",
  tipo: "respondida",
  fuentes: [{ documento: "a.pdf", nombre: "Formato", pagina: "1", puntaje: 0.7 }],
};

beforeEach(() => enviar.mockReset());

describe("Calificar", () => {
  it("envía la pregunta, la respuesta, las fuentes y la valoración, y avisa a quien la usa", async () => {
    enviar.mockResolvedValue();
    const alCalificar = vi.fn();
    render(<Calificar mensaje={mensaje} pregunta="¿Cuánto mide?" onCalificada={alCalificar} />);
    await userEvent.click(screen.getByRole("button", { name: "No útil" }));
    expect(enviar).toHaveBeenCalledWith({
      pregunta: "¿Cuánto mide?",
      respuesta: "300 palabras",
      fuentes: mensaje.fuentes,
      tipo: "respondida",
      util: false,
    });
    expect(alCalificar).toHaveBeenCalledWith("a1", "no_util");
  });

  it("avisa antes de calificar qué se guarda y que no debe haber datos personales", () => {
    render(<Calificar mensaje={mensaje} pregunta="p" onCalificada={vi.fn()} />);
    const grupo = screen.getByRole("group", { name: "¿Te fue útil esta respuesta?" });
    expect(grupo).toHaveAccessibleDescription(/sin datos personales.*no califiques/);
  });

  it("agrupa los botones bajo la pregunta para los lectores de pantalla", () => {
    render(<Calificar mensaje={mensaje} pregunta="p" onCalificada={vi.fn()} />);
    expect(screen.getByRole("group", { name: "¿Te fue útil esta respuesta?" })).toBeInTheDocument();
  });

  it("si ya fue calificada muestra el agradecimiento y la nota de privacidad, sin botones", () => {
    render(<Calificar mensaje={{ ...mensaje, valoracion: "util" }} pregunta="p" onCalificada={vi.fn()} />);
    expect(screen.getByText(/Gracias por tu opinión/)).toHaveTextContent("sin datos personales");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("si falla muestra el error y deja volver a intentar", async () => {
    enviar.mockRejectedValueOnce(new ErrorApi("red"));
    const alCalificar = vi.fn();
    const avisar = vi.fn();
    render(<Calificar mensaje={mensaje} pregunta="p" onCalificada={alCalificar} onAviso={avisar} />);
    await userEvent.click(screen.getByRole("button", { name: "Útil" }));
    expect(await screen.findByText(/No pudimos conectar/)).toBeInTheDocument();
    expect(avisar).toHaveBeenCalledWith(expect.stringMatching(/No pudimos conectar/));
    expect(alCalificar).not.toHaveBeenCalled();
    enviar.mockResolvedValueOnce();
    await userEvent.click(screen.getByRole("button", { name: "Útil" }));
    expect(alCalificar).toHaveBeenCalledWith("a1", "util");
    expect(screen.queryByText(/No pudimos conectar/)).not.toBeInTheDocument();
  });

  it("un error que no es de la API se muestra como error interno", async () => {
    enviar.mockRejectedValueOnce(new Error("detalle interno"));
    render(<Calificar mensaje={mensaje} pregunta="p" onCalificada={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Útil" }));
    expect(await screen.findByText("Ocurrió un error inesperado. Intenta de nuevo.")).toBeInTheDocument();
  });

  it("no envía dos veces mientras espera la respuesta", async () => {
    let terminar: () => void = () => {};
    enviar.mockReturnValue(new Promise<void>((ok) => (terminar = ok)));
    render(<Calificar mensaje={mensaje} pregunta="p" onCalificada={vi.fn()} />);
    const util = screen.getByRole("button", { name: "Útil" });
    await userEvent.click(util);
    expect(util).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(util);
    expect(enviar).toHaveBeenCalledTimes(1);
    terminar();
  });
});
