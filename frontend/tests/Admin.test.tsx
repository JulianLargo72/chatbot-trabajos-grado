import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Admin from "@/components/Admin";
import { ErrorAdmin, consultarCalificaciones, reindexar } from "@/lib/admin";
import type { CalificacionRegistrada, ListaCalificaciones } from "@/lib/tipos";

vi.mock("@/lib/admin", async (original) => ({
  ...(await original<typeof import("@/lib/admin")>()),
  consultarCalificaciones: vi.fn(),
  reindexar: vi.fn(),
}));
const consultar = vi.mocked(consultarCalificaciones);
const reindexarMock = vi.mocked(reindexar);

const tarjeta = (id: number, util = true): CalificacionRegistrada => ({
  id,
  creada_en: "2026-12-12T10:00:00+00:00",
  pregunta: `Pregunta ${id}`,
  respuesta: `Respuesta ${id}`,
  fuentes: [{ documento: "a.pdf", nombre: "Formato", pagina: "2", puntaje: 0.8 }],
  tipo: "respondida",
  util,
});
const datos = (ids: number[], total = ids.length): ListaCalificaciones => ({
  resumen: { total, utiles: total - 1, no_utiles: 1 },
  calificaciones: ids.map((id) => tarjeta(id, id !== 2)),
});

beforeEach(() => {
  consultar.mockReset();
  reindexarMock.mockReset();
});

async function entrar(clave = "clave-buena") {
  await userEvent.type(screen.getByLabelText("Clave de administrador"), clave);
  await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
}

describe("Admin", () => {
  it("pide la clave y la oculta mientras se escribe", () => {
    render(<Admin />);
    expect(screen.getByLabelText("Clave de administrador")).toHaveAttribute("type", "password");
    expect(screen.getByLabelText("Clave de administrador")).toBeRequired();
  });

  it("con una clave incorrecta muestra el error y no abre el panel", async () => {
    consultar.mockRejectedValue(new ErrorAdmin("clave"));
    render(<Admin />);
    await entrar("mala");
    expect(await screen.findByRole("alert")).toHaveTextContent("La clave no es correcta.");
    expect(screen.queryByRole("heading", { name: "Calificaciones" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Clave de administrador")).toHaveAttribute("aria-invalid", "true");
  });

  it("con la clave correcta muestra el resumen y las calificaciones, y no guarda la clave", async () => {
    consultar.mockResolvedValue(datos([3, 2, 1]));
    const almacenar = vi.spyOn(Storage.prototype, "setItem");
    render(<Admin />);
    await entrar();
    expect(await screen.findByRole("heading", { name: "Calificaciones" })).toBeInTheDocument();
    expect(consultar).toHaveBeenCalledWith("clave-buena", 0, expect.any(AbortSignal));
    expect(screen.getByText("Pregunta 3")).toBeInTheDocument();
    expect(screen.getByText("No útil")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Administración" })).toHaveFocus();
    expect(almacenar).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain("clave-buena");
    almacenar.mockRestore();
  });

  it("muestra el texto de la respuesta como texto plano, sin interpretar HTML", async () => {
    const peligrosa = { ...tarjeta(1), respuesta: "<img src=x onerror=alert(1)>", pregunta: "<b>hola</b>" };
    consultar.mockResolvedValue({
      resumen: { total: 1, utiles: 1, no_utiles: 0 },
      calificaciones: [peligrosa],
    });
    const { container } = render(<Admin />);
    await entrar();
    expect(await screen.findByText("<b>hola</b>")).toBeInTheDocument();
    expect(container.querySelector("img, b")).toBeNull();
  });

  it("sin calificaciones lo explica", async () => {
    consultar.mockResolvedValue(datos([], 0));
    render(<Admin />);
    await entrar();
    expect(await screen.findByText(/Todavía no hay calificaciones/)).toBeInTheDocument();
  });

  it("Ver más agrega la siguiente página sin repetir las que ya estaban", async () => {
    consultar.mockResolvedValueOnce(datos([5, 4], 4));
    render(<Admin />);
    await entrar();
    consultar.mockResolvedValueOnce(datos([4, 3, 2], 4));
    await userEvent.click(await screen.findByRole("button", { name: "Ver más" }));
    await waitFor(() => expect(screen.getByText("Pregunta 2")).toBeInTheDocument());
    expect(consultar).toHaveBeenLastCalledWith("clave-buena", 2, expect.any(AbortSignal));
    expect(screen.getAllByText(/^Pregunta \d$/)).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Ver más" })).not.toBeInTheDocument();
  });

  it("Actualizar recarga desde el principio", async () => {
    consultar.mockResolvedValueOnce(datos([1]));
    render(<Admin />);
    await entrar();
    consultar.mockResolvedValueOnce(datos([2, 1], 2));
    await userEvent.click(await screen.findByRole("button", { name: "Actualizar" }));
    expect(await screen.findByText("Pregunta 2")).toBeInTheDocument();
    expect(consultar).toHaveBeenLastCalledWith("clave-buena", 0, expect.any(AbortSignal));
  });

  it("si la clave deja de servir a mitad de la sesión, cierra la sesión", async () => {
    consultar.mockResolvedValueOnce(datos([1]));
    render(<Admin />);
    await entrar();
    consultar.mockRejectedValueOnce(new ErrorAdmin("clave"));
    await userEvent.click(await screen.findByRole("button", { name: "Actualizar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La clave no es correcta.");
    expect(screen.getByLabelText("Clave de administrador")).toHaveValue("");
  });

  it("un error de red al actualizar se muestra sin cerrar la sesión", async () => {
    consultar.mockResolvedValueOnce(datos([1]));
    render(<Admin />);
    await entrar();
    consultar.mockRejectedValueOnce(new ErrorAdmin("red"));
    await userEvent.click(await screen.findByRole("button", { name: "Actualizar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/No pudimos conectar/);
    expect(screen.getByRole("heading", { name: "Calificaciones" })).toBeInTheDocument();
  });

  it("Cerrar sesión olvida la clave y los datos", async () => {
    consultar.mockResolvedValue(datos([1]));
    render(<Admin />);
    await entrar();
    await userEvent.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
    expect(screen.queryByText("Pregunta 1")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Clave de administrador")).toHaveValue("");
  });

  it("reindexa con la clave y muestra el resultado", async () => {
    consultar.mockResolvedValue(datos([1]));
    reindexarMock.mockResolvedValue({
      documentos: 2,
      paginas: 6,
      fragmentos: 9,
      vectores: 9,
      verificacion_ok: true,
      segundos: 2.21,
    });
    render(<Admin />);
    await entrar();
    await userEvent.click(await screen.findByRole("button", { name: "Reindexar documentos" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Listo. 2 documentos, 6 páginas, 9 fragmentos y 9 vectores en 2.2 s.",
    );
    expect(reindexarMock).toHaveBeenCalledWith("clave-buena", expect.any(AbortSignal));
  });

  it("avisa si la verificación del índice falló y si ya hay una reindexación en curso", async () => {
    consultar.mockResolvedValue(datos([1]));
    reindexarMock.mockResolvedValueOnce({
      documentos: 2,
      paginas: 6,
      fragmentos: 9,
      vectores: 8,
      verificacion_ok: false,
      segundos: 1,
    });
    render(<Admin />);
    await entrar();
    await userEvent.click(await screen.findByRole("button", { name: "Reindexar documentos" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/la verificación del índice falló/);
    reindexarMock.mockRejectedValueOnce(new ErrorAdmin("ocupado"));
    await userEvent.click(screen.getByRole("button", { name: "Reindexar documentos" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Ya hay una reindexación en curso/);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("al cerrar sesión el foco vuelve al campo de la clave", async () => {
    consultar.mockResolvedValue(datos([1]));
    render(<Admin />);
    await entrar();
    await userEvent.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
    expect(screen.getByLabelText("Clave de administrador")).toHaveFocus();
  });

  it("una respuesta que llega después de cerrar la sesión no se muestra en la siguiente", async () => {
    consultar.mockResolvedValueOnce(datos([1]));
    render(<Admin />);
    await entrar();
    let llegar!: (v: ListaCalificaciones) => void;
    consultar.mockReturnValueOnce(new Promise((r) => (llegar = r)));
    await userEvent.click(await screen.findByRole("button", { name: "Actualizar" }));
    await userEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(consultar.mock.calls.at(-1)?.[2]?.aborted).toBe(true);
    llegar(datos([9]));
    await Promise.resolve();
    expect(screen.queryByText("Pregunta 9")).not.toBeInTheDocument();
  });

  it("un error inesperado que no es de la API se muestra como error interno", async () => {
    consultar.mockRejectedValue(new Error("algo raro con detalles internos"));
    render(<Admin />);
    await entrar();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Ocurrió un error inesperado.");
    expect(alerta).not.toHaveTextContent("detalles internos");
  });
});
