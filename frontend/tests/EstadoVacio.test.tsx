import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EstadoVacio from "@/components/EstadoVacio";

describe("EstadoVacio", () => {
  it("explica que los formatos son la base de los trabajos de grado de toda la institución", () => {
    render(<EstadoVacio onElegir={() => {}} />);
    expect(screen.getByText(/formatos oficiales de anteproyecto/i)).toHaveTextContent(
      /todos los programas de la institución/,
    );
  });

  it("atribuye el logo con su licencia y abre la fuente en otra pestaña", () => {
    render(<EstadoVacio onElegir={() => {}} />);
    const enlace = screen.getByRole("link", { name: /CC BY-SA 4.0, vía Wikimedia Commons/ });
    expect(enlace).toHaveAttribute("href", expect.stringContaining("commons.wikimedia.org"));
    expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("ofrece tres preguntas de ejemplo que se envían al pulsarlas", async () => {
    const onElegir = vi.fn();
    render(<EstadoVacio onElegir={onElegir} />);
    const botones = screen.getAllByRole("button");
    expect(botones).toHaveLength(3);
    await userEvent.click(screen.getByRole("button", { name: "¿Qué norma de citación se debe usar?" }));
    expect(onElegir).toHaveBeenCalledWith("¿Qué norma de citación se debe usar?");
  });
});
