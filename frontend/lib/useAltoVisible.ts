"use client";

import { useEffect, useState } from "react";

const ALTO_COMPACTO = 500;

/**
 * Fija `--alto-visible` con el alto realmente visible: Safari en iOS no reduce `100dvh` cuando
 * aparece el teclado, y sin esto la caja de escritura quedaría debajo de él.
 */
export function useAltoVisible() {
  const [compacto, setCompacto] = useState(false);

  useEffect(() => {
    const visual = window.visualViewport;
    const raiz = document.documentElement;
    function medir() {
      // Con zoom de pellizco el alto visual no es el de la página: se deja el 100dvh del CSS
      if (visual && visual.scale !== 1) {
        raiz.style.removeProperty("--alto-visible");
        setCompacto(false);
        return;
      }
      const alto = Math.round(visual?.height ?? window.innerHeight);
      raiz.style.setProperty("--alto-visible", `${alto}px`);
      setCompacto(alto < ALTO_COMPACTO);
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

  return { compacto };
}
