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

  it("no lleva la atribución del logo: vive en la página de créditos", () => {
    render(<EstadoVacio onElegir={() => {}} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText(/CC BY-SA/)).not.toBeInTheDocument();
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
