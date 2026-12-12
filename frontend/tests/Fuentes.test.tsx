import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import Fuentes from "@/components/Fuentes";
import Mensaje from "@/components/Mensaje";
import type { RespuestaChat } from "@/lib/tipos";

// Respuesta tal como la entrega la API
const apiRespondida: RespuestaChat = {
  respuesta: "- El resumen tiene **250 palabras**.",
  tipo: "respondida",
  fuentes: [
    {
      documento: "Formato_anteproyecto_limpio.pdf",
      nombre: "Formato de anteproyecto",
      pagina: "2",
      puntaje: 0.81,
    },
    {
      documento: "Formato_proyecto_limpio.pdf",
      nombre: "Formato de proyecto de grado",
      pagina: "4",
      puntaje: 0.74,
    },
    {
      documento: "Formato_anteproyecto_limpio.pdf",
      nombre: "Formato de anteproyecto",
      pagina: "3",
      puntaje: 0.7,
    },
  ],
};

function comoMensaje(r: RespuestaChat) {
  return { id: "a", rol: "asistente" as const, texto: r.respuesta, tipo: r.tipo, fuentes: r.fuentes };
}

describe("Fuentes", () => {
  it("muestra una etiqueta 'nombre · p. X' por fuente, en el orden de la API", () => {
    render(<Fuentes fuentes={apiRespondida.fuentes} />);
    const etiquetas = within(screen.getByRole("list", { name: "Fuentes" }))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(etiquetas).toEqual(apiRespondida.fuentes.map((f) => `${f.nombre} · p. ${f.pagina}`));
  });

  it("no renderiza nada si no hay fuentes", () => {
    const { container } = render(<Fuentes fuentes={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Mensaje según el tipo de respuesta", () => {
  it("respondida: Markdown y las etiquetas de las fuentes de la API", () => {
    render(<Mensaje mensaje={comoMensaje(apiRespondida)} />);
    expect(screen.getByText("250 palabras").tagName).toBe("STRONG");
    const etiquetas = screen.getAllByRole("listitem").filter((li) => li.textContent?.includes(" · p. "));
    expect(etiquetas.map((li) => li.textContent)).toEqual(
      apiRespondida.fuentes.map((f) => `${f.nombre} · p. ${f.pagina}`),
    );
  });

  it.each(["sin_informacion", "fuera_de_dominio"] as const)(
    "%s: muestra el mensaje de la API como nota, sin fuentes",
    (tipo) => {
      const r: RespuestaChat = {
        respuesta: "No encontré esa información en los documentos.",
        tipo,
        // Aunque la API enviara fuentes, no se muestran
        fuentes: apiRespondida.fuentes,
      };
      render(<Mensaje mensaje={comoMensaje(r)} />);
      expect(screen.getByText("No encontré esa información en los documentos.")).toBeInTheDocument();
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
      expect(screen.queryByRole("list", { name: "Fuentes" })).not.toBeInTheDocument();
    },
  );
});
