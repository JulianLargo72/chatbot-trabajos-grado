import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Mensaje from "@/components/Mensaje";

describe("Mensaje", () => {
  it("muestra la pregunta del usuario como texto plano", () => {
    render(<Mensaje mensaje={{ id: "1", rol: "usuario", texto: "<b>hola</b>" }} />);
    expect(screen.getByText("<b>hola</b>")).toBeInTheDocument();
  });

  it("convierte las viñetas de Markdown de la respuesta en una lista", () => {
    render(
      <Mensaje
        mensaje={{ id: "2", rol: "asistente", texto: "- uno\n- dos", tipo: "respondida", fuentes: [] }}
      />,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("no interpreta HTML crudo dentro de la respuesta", () => {
    const { container } = render(
      <Mensaje
        mensaje={{
          id: "3",
          rol: "asistente",
          texto: "hola <img src=x onerror=alert(1)> <script>alert(1)</script>",
          tipo: "respondida",
          fuentes: [],
        }}
      />,
    );
    expect(container.querySelector("img, script")).toBeNull();
  });
});
