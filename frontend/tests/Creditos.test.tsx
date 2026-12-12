import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Creditos from "@/app/creditos/page";

describe("página de créditos", () => {
  it("atribuye el logo: autor, fuente, licencia y sin modificaciones", () => {
    render(<Creditos />);
    expect(screen.getByRole("heading", { level: 2, name: "Créditos" })).toBeInTheDocument();
    expect(screen.getByText(/Institución Universitaria Politécnico\s+Grancolombiano/)).toBeInTheDocument();
    const fuente = screen.getByRole("link", { name: "Wikimedia Commons" });
    expect(fuente).toHaveAttribute("href", expect.stringContaining("commons.wikimedia.org"));
    expect(fuente).toHaveAttribute("rel", "noopener noreferrer");
    const licencia = screen.getByRole("link", { name: "CC BY-SA 4.0" });
    expect(licencia).toHaveAttribute("href", "https://creativecommons.org/licenses/by-sa/4.0/");
    expect(screen.getByText(/sin modificaciones/)).toBeInTheDocument();
  });

  it("permite volver al asistente", () => {
    render(<Creditos />);
    expect(screen.getByRole("link", { name: "Volver al asistente" })).toHaveAttribute("href", "/");
  });
});
