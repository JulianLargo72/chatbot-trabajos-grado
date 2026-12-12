import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CajaPregunta from "@/components/CajaPregunta";

function montar(props: Partial<React.ComponentProps<typeof CajaPregunta>> = {}) {
  const onEnviar = vi.fn();
  render(<CajaPregunta onEnviar={onEnviar} deshabilitada={false} {...props} />);
  return { onEnviar, caja: screen.getByRole("textbox", { name: /pregunta/i }) };
}

// El mensaje vive en un elemento siempre presente con aria-live (no en un alert que aparece de golpe)
const aviso = () => document.getElementById("pregunta-mensaje") as HTMLElement;

describe("CajaPregunta", () => {
  it("el contenedor del mensaje existe vacío y es una región cortés", () => {
    montar();
    expect(aviso()).toBeEmptyDOMElement();
    expect(aviso()).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("envía con Enter y limpia la caja", async () => {
    const { onEnviar, caja } = montar();
    await userEvent.type(caja, "¿Qué es el resumen?{Enter}");
    expect(onEnviar).toHaveBeenCalledWith("¿Qué es el resumen?");
    expect(caja).toHaveValue("");
  });

  it("Shift+Enter agrega un salto de línea y no envía", async () => {
    const { onEnviar, caja } = montar();
    await userEvent.type(caja, "hola{Shift>}{Enter}{/Shift}mundo");
    expect(onEnviar).not.toHaveBeenCalled();
    expect(caja).toHaveValue("hola\nmundo");
  });

  it("envía con el botón Enviar", async () => {
    const { onEnviar, caja } = montar();
    await userEvent.type(caja, "tres");
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onEnviar).toHaveBeenCalledWith("tres");
  });

  it("rechaza menos de 3 caracteres con un mensaje claro", async () => {
    const { onEnviar, caja } = montar();
    await userEvent.type(caja, "a{Enter}");
    expect(onEnviar).not.toHaveBeenCalled();
    expect(aviso()).toHaveTextContent("al menos 3 caracteres");
  });

  it("ignora los espacios al contar y no envía vacío", async () => {
    const { onEnviar, caja } = montar();
    await userEvent.type(caja, "   {Enter}");
    expect(onEnviar).not.toHaveBeenCalled();
  });

  it("muestra el contador cerca del límite y bloquea más de 1000", async () => {
    const { onEnviar, caja } = montar();
    await userEvent.click(caja);
    await userEvent.paste("a".repeat(950));
    expect(screen.getByText("950 / 1000")).toBeInTheDocument();
    await userEvent.paste("b".repeat(51));
    expect(aviso()).toHaveTextContent("1000 caracteres");
    expect(screen.getByRole("button", { name: "Enviar" })).toBeDisabled();
    await userEvent.keyboard("{Enter}");
    expect(onEnviar).not.toHaveBeenCalled();
  });

  it("no muestra el contador con textos cortos", async () => {
    const { caja } = montar();
    await userEvent.type(caja, "hola");
    expect(screen.queryByText(/\/ 1000/)).not.toBeInTheDocument();
  });

  it("queda deshabilitada mientras se espera la respuesta", async () => {
    const { onEnviar, caja } = montar({ deshabilitada: true });
    expect(screen.getByRole("button", { name: "Enviar" })).toHaveAttribute("aria-disabled", "true");
    await userEvent.type(caja, "hola mundo{Enter}");
    expect(onEnviar).not.toHaveBeenCalled();
  });
});
