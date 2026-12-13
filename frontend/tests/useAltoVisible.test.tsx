import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useAltoVisible } from "@/lib/useAltoVisible";

type Visual = EventTarget & { height: number; scale: number; offsetTop: number };

function simularVisual(alto: number, offsetTop = 0) {
  const visual = Object.assign(new EventTarget(), { height: alto, scale: 1, offsetTop }) as Visual;
  vi.stubGlobal("visualViewport", visual);
  return visual;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty("--alto-visible");
});

describe("useAltoVisible", () => {
  it("fija --alto-visible con el alto visible y se compacta por debajo de 500 px", () => {
    const visual = simularVisual(800);
    const { result } = renderHook(() => useAltoVisible());
    expect(document.documentElement.style.getPropertyValue("--alto-visible")).toBe("800px");
    expect(result.current.compacto).toBe(false);
    act(() => {
      visual.height = 300; // teclado abierto
      visual.dispatchEvent(new Event("resize"));
    });
    expect(document.documentElement.style.getPropertyValue("--alto-visible")).toBe("300px");
    expect(result.current.compacto).toBe(true);
  });

  it("con zoom de pellizco deja el 100dvh del CSS y no se compacta", () => {
    const visual = simularVisual(400);
    visual.scale = 2;
    document.documentElement.style.setProperty("--alto-visible", "999px");
    const { result } = renderHook(() => useAltoVisible());
    expect(document.documentElement.style.getPropertyValue("--alto-visible")).toBe("");
    expect(result.current.compacto).toBe(false);
  });

  it("con zoom no devuelve la página a su sitio, porque el desplazamiento es legítimo", () => {
    const desplazar = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const visual = simularVisual(500, 120);
    visual.scale = 2;
    renderHook(() => useAltoVisible());
    expect(desplazar).not.toHaveBeenCalled();
    desplazar.mockRestore();
  });

  it("devuelve la página a su sitio si el navegador la desplazó", () => {
    const desplazar = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    simularVisual(500, 120);
    renderHook(() => useAltoVisible());
    expect(desplazar).toHaveBeenCalledWith(0, 0);
    desplazar.mockRestore();
  });

  it("al desmontar quita la variable", () => {
    simularVisual(700);
    const { unmount } = renderHook(() => useAltoVisible());
    unmount();
    expect(document.documentElement.style.getPropertyValue("--alto-visible")).toBe("");
  });

  it("detecta el teclado abierto y el caso mínimo del celular horizontal", () => {
    const visual = simularVisual(window.innerHeight);
    const { result } = renderHook(() => useAltoVisible());
    expect(result.current).toEqual({ compacto: false, teclado: false, minimo: false });
    act(() => {
      visual.height = 420; // teclado abierto en vertical
      visual.dispatchEvent(new Event("resize"));
    });
    expect(result.current).toEqual({ compacto: true, teclado: true, minimo: false });
    act(() => {
      visual.height = 90; // teclado abierto en horizontal
      visual.dispatchEvent(new Event("resize"));
    });
    expect(result.current).toEqual({ compacto: true, teclado: true, minimo: true });
  });

  it("sin visualViewport usa el alto de la ventana", () => {
    vi.stubGlobal("visualViewport", undefined);
    renderHook(() => useAltoVisible());
    expect(document.documentElement.style.getPropertyValue("--alto-visible")).toBe(`${window.innerHeight}px`);
  });
});
