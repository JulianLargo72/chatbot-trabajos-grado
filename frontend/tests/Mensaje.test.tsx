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

  const asistente = (texto: string) => (
    <Mensaje mensaje={{ id: "9", rol: "asistente", texto, tipo: "respondida", fuentes: [] }} />
  );

  it("también se puede calificar una respuesta sin información", async () => {
    render(
      <Mensaje
        mensaje={{
          id: "5",
          rol: "asistente",
          texto: "No hay información",
          tipo: "sin_informacion",
          fuentes: [],
        }}
        pregunta="¿Algo?"
        onCalificada={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: "No útil" })).toBeInTheDocument();
  });

  it("quita imágenes y títulos de Markdown conservando su texto", () => {
    const { container } = render(asistente("# Título\n\n![alt de imagen](https://x.co/i.png)\n\nTexto"));
    expect(container.querySelector("img, h1, h2, h3, h4, h5, h6")).toBeNull();
    expect(screen.getByText(/Título/)).toBeInTheDocument();
  });

  it.each([
    ["https://poli.edu.co.otro.com/x"],
    ["https://evilpoli.edu.co/x"],
    ["http://poli.edu.co/x"],
    ["https://ejemplo.com/x"],
  ])("un enlace a %s no se puede abrir con un clic y muestra su dirección", (url) => {
    render(asistente(`Entra a [el portal oficial](${url}).`));
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(/el portal oficial/)).toHaveTextContent(`el portal oficial (${url})`);
  });

  it("los subdominios de poli.edu.co sí se abren", () => {
    render(asistente("Mira [el sitio](https://www.poli.edu.co/x)."));
    expect(screen.getByRole("link", { name: /el sitio/ })).toHaveAttribute(
      "href",
      "https://www.poli.edu.co/x",
    );
  });

  it("un enlace con javascript: queda como texto inerte", () => {
    render(asistente("[haz clic](javascript:alert(1))"));
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("abre los enlaces en otra pestaña de forma segura y lo avisa a los lectores de pantalla", () => {
    render(asistente("Consulta [el formato](https://poli.edu.co/formato)."));
    const enlace = screen.getByRole("link", { name: /el formato/ });
    expect(enlace).toHaveAttribute("href", "https://poli.edu.co/formato");
    expect(enlace).toHaveAttribute("target", "_blank");
    expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
    expect(enlace).toHaveAccessibleName("el formato (se abre en otra pestaña)");
  });
});
