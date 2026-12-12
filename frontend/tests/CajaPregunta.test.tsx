import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import userEvent from "@testing-library/user-event";
import CajaPregunta from "@/components/CajaPregunta";

function montar(props: Partial<React.ComponentProps<typeof CajaPregunta>> = {}) {
  const onEnviar = vi.fn();
  const onDetener = vi.fn();
  render(<CajaPregunta onEnviar={onEnviar} onDetener={onDetener} deshabilitada={false} {...props} />);
  return { onEnviar, onDetener, caja: screen.getByRole("textbox", { name: /pregunta/i }) };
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

  it("al esperar, el botón pasa a Detener y no envía otra pregunta", async () => {
    const { onEnviar, onDetener, caja } = montar({ deshabilitada: true });
    expect(screen.queryByRole("button", { name: "Enviar" })).not.toBeInTheDocument();
    await userEvent.type(caja, "hola mundo{Enter}");
    expect(onEnviar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Detener" }));
    expect(onDetener).toHaveBeenCalledTimes(1);
  });

  describe("pantalla táctil", () => {
    beforeEach(() => {
      vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)" }));
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("Enter hace salto de línea y no envía", async () => {
      const { onEnviar, caja } = montar();
      await userEvent.type(caja, "hola{Enter}mundo");
      expect(onEnviar).not.toHaveBeenCalled();
      expect(caja).toHaveValue("hola\nmundo");
    });

    it("se envía con el botón", async () => {
      const { onEnviar, caja } = montar();
      await userEvent.type(caja, "una pregunta");
      await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
      expect(onEnviar).toHaveBeenCalledWith("una pregunta");
    });
  });

  it("Detener está habilitado mientras se espera", async () => {
    const { onDetener } = montar({ deshabilitada: true });
    expect(screen.getByRole("button", { name: "Detener" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Detener" }));
    expect(onDetener).toHaveBeenCalled();
  });

  it("conserva y envía el texto escrito antes de que React hidrate", async () => {
    const onEnviar = vi.fn();
    const caja = <CajaPregunta onEnviar={onEnviar} onDetener={() => {}} deshabilitada={false} />;
    const contenedor = document.createElement("div");
    contenedor.innerHTML = renderToString(caja);
    document.body.append(contenedor);
    const area = contenedor.querySelector("textarea") as HTMLTextAreaElement;
    area.value = "pregunta escrita antes";
    await act(async () => {
      hydrateRoot(contenedor, caja);
    });
    expect(area).toHaveValue("pregunta escrita antes");
    expect(area).toHaveAttribute("aria-invalid", "false");
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onEnviar).toHaveBeenCalledWith("pregunta escrita antes");
    contenedor.remove();
  });
});
