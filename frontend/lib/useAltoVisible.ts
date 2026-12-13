"use client";

import { useEffect, useState } from "react";

const ALTO_COMPACTO = 500;
// Por debajo de este alto, con el teclado abierto (celular horizontal), solo cabe la caja
const ALTO_MINIMO = 300;
// Diferencia mínima entre la ventana y el área visible para considerar abierto el teclado
const MARGEN_TECLADO = 120;

type Estado = { compacto: boolean; teclado: boolean; minimo: boolean };
const NORMAL: Estado = { compacto: false, teclado: false, minimo: false };

/**
 * Fija `--alto-visible` con el alto realmente visible: Safari en iOS no reduce `100dvh` cuando
 * aparece el teclado, y sin esto la caja de escritura quedaría debajo de él.
 */
export function useAltoVisible(): Estado {
  const [estado, setEstado] = useState<Estado>(NORMAL);

  useEffect(() => {
    const visual = window.visualViewport;
    const raiz = document.documentElement;
    function fijar(siguiente: Estado) {
      setEstado((actual) =>
        actual.compacto === siguiente.compacto &&
        actual.teclado === siguiente.teclado &&
        actual.minimo === siguiente.minimo
          ? actual
          : siguiente,
      );
    }
    function medir() {
      // Con zoom de pellizco el alto visual no es el de la página: se deja el 100dvh del CSS
      if (visual && visual.scale !== 1) {
        raiz.style.removeProperty("--alto-visible");
        fijar(NORMAL);
        return;
      }
      const alto = Math.round(visual?.height ?? window.innerHeight);
      raiz.style.setProperty("--alto-visible", `${alto}px`);
      const teclado = !!visual && window.innerHeight - alto > MARGEN_TECLADO;
      fijar({ compacto: alto < ALTO_COMPACTO, teclado, minimo: teclado && alto < ALTO_MINIMO });
      // Safari desplaza la página al enfocar la caja: se devuelve a su sitio
      if (visual && visual.offsetTop > 0) window.scrollTo(0, 0);
    }
    medir();
    visual?.addEventListener("resize", medir);
    visual?.addEventListener("scroll", medir);
    window.addEventListener("resize", medir);
    return () => {
      visual?.removeEventListener("resize", medir);
      visual?.removeEventListener("scroll", medir);
      window.removeEventListener("resize", medir);
      raiz.style.removeProperty("--alto-visible");
    };
  }, []);

  return estado;
}
