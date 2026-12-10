import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EstadoVacio from "@/components/EstadoVacio";

describe("EstadoVacio", () => {
  it("explica el alcance sin prometer cubrir todo el Politécnico", () => {
    render(<EstadoVacio onElegir={() => {}} />);
    expect(screen.getByText(/formatos oficiales de anteproyecto/i)).toBeInTheDocument();
    expect(screen.getByText(/Facultad de Ingeniería, Diseño e Innovación/)).toBeInTheDocument();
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
