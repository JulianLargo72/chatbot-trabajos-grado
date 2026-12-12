import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

// jsdom no implementa el desplazamiento de elementos
Element.prototype.scrollTo = function (this: Element, opciones?: ScrollToOptions | number) {
  if (typeof opciones === "object" && opciones.top !== undefined) this.scrollTop = opciones.top;
} as typeof Element.prototype.scrollTo;
