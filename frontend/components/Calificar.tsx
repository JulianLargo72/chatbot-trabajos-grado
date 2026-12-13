"use client";

import { useEffect, useRef, useState } from "react";
import { ErrorApi, enviarCalificacion } from "@/lib/api";
import type { MensajeAsistente, Valoracion } from "@/lib/tipos";
import styles from "./Calificar.module.css";

type Props = {
  mensaje: MensajeAsistente;
  /** La pregunta del estudiante a la que responde el mensaje. */
  pregunta: string;
  onCalificada: (id: string, valoracion: Valoracion) => void;
  /** Los errores se anuncian en la región viva de la pantalla, no dentro del hilo. */
  onAviso?: (texto: string) => void;
};

export default function Calificar({ mensaje, pregunta, onCalificada, onAviso }: Props) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Al calificar desaparecen los botones: el foco pasa al agradecimiento para no perderse en la página
  const [pidioCalificar, setPidioCalificar] = useState(false);
  const gracias = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (pidioCalificar && mensaje.valoracion) gracias.current?.focus({ preventScroll: true });
  }, [pidioCalificar, mensaje.valoracion]);

  async function calificar(valoracion: Valoracion) {
    if (enviando) return;
    setEnviando(true);
    setError(null);
    try {
      await enviarCalificacion({
        pregunta,
        respuesta: mensaje.texto,
        fuentes: mensaje.fuentes,
        tipo: mensaje.tipo,
        util: valoracion === "util",
      });
      setPidioCalificar(true);
      onCalificada(mensaje.id, valoracion);
    } catch (e) {
      const aviso = e instanceof ErrorApi ? e.message : new ErrorApi("interno").message;
      setError(aviso);
      onAviso?.(aviso);
    } finally {
      setEnviando(false);
    }
  }

  if (mensaje.valoracion) {
    return (
      <p ref={gracias} tabIndex={-1} className={styles.gracias}>
        Gracias por tu opinión. Guardamos la pregunta y la respuesta, sin datos personales, para mejorar el
        asistente.
      </p>
    );
  }

  return (
    <div className={styles.barra}>
      <span id={`calificar-${mensaje.id}`} className={styles.titulo}>
        ¿Te fue útil esta respuesta?
      </span>
      <div
        role="group"
        aria-labelledby={`calificar-${mensaje.id}`}
        aria-describedby={`privacidad-${mensaje.id}`}
        className={styles.botones}
      >
        <button
          type="button"
          className={styles.boton}
          aria-disabled={enviando}
          onClick={() => calificar("util")}
        >
          Útil
        </button>
        <button
          type="button"
          className={styles.boton}
          aria-disabled={enviando}
          onClick={() => calificar("no_util")}
        >
          No útil
        </button>
      </div>
      <p id={`privacidad-${mensaje.id}`} className={styles.privacidad}>
        Al calificar se guardan tu pregunta y esta respuesta, sin datos personales. Si escribiste alguno
        (nombre, correo, teléfono), no califiques.
      </p>
      {error && <p className={styles.error}>{error}</p>}
    </div>
  );
}
