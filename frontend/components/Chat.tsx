"use client";

import { useEffect, useRef, useState } from "react";
import { ErrorApi, despertarBackend, enviarPregunta } from "@/lib/api";
import { borrarHistorial, guardarHistorial, leerHistorial } from "@/lib/historial";
import type { MensajeChat } from "@/lib/tipos";
import Cargando from "./Cargando";
import CajaPregunta from "./CajaPregunta";
import ErrorMensaje from "./ErrorMensaje";
import EstadoVacio from "./EstadoVacio";
import Mensaje from "./Mensaje";
import styles from "./Chat.module.css";

const nuevoId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function Chat() {
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [pendiente, setPendiente] = useState(false);
  // El error vive solo en memoria: no se guarda en la sesión para no romper el historial al recargar
  const [error, setError] = useState<{ mensaje: string; pregunta: string } | null>(null);
  // La ref evita perder mensajes cuando la respuesta llega después de otro render
  const actual = useRef<MensajeChat[]>([]);
  const fin = useRef<HTMLDivElement>(null);

  // El historial se lee tras montar: en el servidor no hay sessionStorage
  useEffect(() => {
    const guardado = leerHistorial();
    actual.current = guardado;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza con sessionStorage, solo disponible en el navegador
    setMensajes(guardado);
  }, []);

  // Despierta el servicio gratuito sin bloquear la interfaz
  useEffect(() => {
    void despertarBackend();
  }, []);

  useEffect(() => {
    const reducir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    fin.current?.scrollIntoView({ behavior: reducir ? "auto" : "smooth", block: "end" });
  }, [mensajes, pendiente, error]);

  function fijar(siguiente: MensajeChat[]) {
    actual.current = siguiente;
    setMensajes(siguiente);
    guardarHistorial(siguiente);
  }

  async function enviar(pregunta: string, reintento = false) {
    setError(null);
    // Al reintentar la pregunta ya está en el historial: no se duplica
    if (!reintento) fijar([...actual.current, { id: nuevoId(), rol: "usuario", texto: pregunta }]);
    setPendiente(true);
    try {
      const r = await enviarPregunta(pregunta);
      fijar([
        ...actual.current,
        { id: nuevoId(), rol: "asistente", texto: r.respuesta, tipo: r.tipo, fuentes: r.fuentes },
      ]);
    } catch (e) {
      const mensaje = e instanceof ErrorApi ? e.message : new ErrorApi("interno").message;
      setError({ mensaje, pregunta });
    } finally {
      setPendiente(false);
    }
  }

  function nuevaConversacion() {
    borrarHistorial();
    actual.current = [];
    setMensajes([]);
    setError(null);
  }

  return (
    <div className={styles.app}>
      <header className={styles.encabezado}>
        <div className={styles.encabezadoInterno}>
          <h1 className={styles.titulo}>
            Politécnico Grancolombiano <span aria-hidden="true">·</span>{" "}
            <span className={styles.subtitulo}>Asistente de trabajos de grado</span>
          </h1>
          {mensajes.length > 0 && (
            <button
              type="button"
              className={styles.nueva}
              onClick={nuevaConversacion}
              disabled={pendiente}
            >
              Nueva conversación
            </button>
          )}
        </div>
      </header>

      <main className={styles.principal}>
        <div className={styles.columna}>
          {mensajes.length === 0 && !pendiente && !error && <EstadoVacio onElegir={enviar} />}
          <div
            role="log"
            aria-live="polite"
            aria-busy={pendiente}
            aria-label="Conversación"
            className={styles.hilo}
          >
            {mensajes.map((m) => (
              <Mensaje key={m.id} mensaje={m} />
            ))}
            {pendiente && <Cargando />}
            {error && (
              <ErrorMensaje mensaje={error.mensaje} onReintentar={() => enviar(error.pregunta, true)} />
            )}
          </div>
          <div ref={fin} />
        </div>
      </main>

      <footer className={styles.pie}>
        <CajaPregunta onEnviar={enviar} deshabilitada={pendiente} />
      </footer>
    </div>
  );
}
