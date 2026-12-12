"use client";

import Image from "next/image";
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

// Logo oficial (Wikimedia Commons, CC BY-SA 4.0); la atribución está en el estado vacío y en
// frontend/public/ATRIBUCIONES.md. Ancho y alto solo fijan la proporción: el tamaño lo da el CSS.
export const LOGO = { src: "/logo-politecnico-grancolombiano.png", ancho: 1280, alto: 728 };

const AVISO_ARRANQUE_MS = 8_000;
const TEXTO_BUSCANDO = "Buscando en los formatos…";
const TEXTO_ARRANQUE = `${TEXTO_BUSCANDO} Estamos activando el asistente. La primera consulta puede tardar hasta un minuto.`;

const nuevoId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function Chat() {
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [pendiente, setPendiente] = useState(false);
  // El error vive solo en memoria: no se guarda en la sesión para no romper el historial al recargar
  const [error, setError] = useState<{ mensaje: string; pregunta: string } | null>(null);
  // La ref evita perder mensajes cuando la respuesta llega después de otro render
  const actual = useRef<MensajeChat[]>([]);
  const fin = useRef<HTMLDivElement>(null);
  const hilo = useRef<HTMLDivElement>(null);
  const abortar = useRef<AbortController | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [lento, setLento] = useState(false);
  // Texto de la última respuesta recién llegada; al restaurar la sesión no se anuncia el historial
  const [respuestaNueva, setRespuestaNueva] = useState("");

  // El historial se lee tras montar: en el servidor no hay sessionStorage
  useEffect(() => {
    const guardado = leerHistorial();
    actual.current = guardado;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza con sessionStorage, solo disponible en el navegador
    setMensajes(guardado);
    // Si se recargó con una pregunta sin respuesta, no queda colgando: se ofrece reintentarla
    const ultimo = guardado.at(-1);
    if (ultimo?.rol === "usuario") {
      setError({ mensaje: "Tu última pregunta no alcanzó a responderse.", pregunta: ultimo.texto });
    }
  }, []);

  // Al salir de la pantalla se cancela la consulta en curso
  useEffect(() => () => abortar.current?.abort(), []);

  // Despierta el servicio gratuito sin bloquear la interfaz
  useEffect(() => {
    void despertarBackend();
  }, []);

  // El servicio gratuito se duerme sin uso: si tarda, se explica por qué
  useEffect(() => {
    if (!pendiente) return;
    const t = setTimeout(() => setLento(true), AVISO_ARRANQUE_MS);
    return () => {
      clearTimeout(t);
      setLento(false);
    };
  }, [pendiente]);

  useEffect(() => {
    const reducir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const comportamiento = reducir ? "auto" : "smooth";
    // Una respuesta nueva se lee desde su primera línea; la carga y el error, al final
    const alInicio = mensajes.at(-1)?.rol === "asistente" && !pendiente && !error;
    if (alInicio) hilo.current?.lastElementChild?.scrollIntoView({ behavior: comportamiento, block: "start" });
    else fin.current?.scrollIntoView({ behavior: comportamiento, block: "end" });
  }, [mensajes, pendiente, error]);

  function fijar(siguiente: MensajeChat[]) {
    actual.current = siguiente;
    setMensajes(siguiente);
    guardarHistorial(siguiente);
  }

  async function enviar(pregunta: string, reintento = false) {
    setError(null);
    setRespuestaNueva("");
    // Elegir un ejemplo, pulsar Enviar o Reintentar no deben dejar el foco en el body
    areaRef.current?.focus();
    // Al reintentar la pregunta ya está en el historial: no se duplica. Si se envía otra, una
    // pregunta anterior sin respuesta (último mensaje del usuario) se descarta para no dejarla colgando.
    if (!reintento) {
      const previos = actual.current;
      const base = previos.at(-1)?.rol === "usuario" ? previos.slice(0, -1) : previos;
      fijar([...base, { id: nuevoId(), rol: "usuario", texto: pregunta }]);
    }
    const control = new AbortController();
    abortar.current = control;
    setPendiente(true);
    try {
      const r = await enviarPregunta(pregunta, control.signal);
      if (control.signal.aborted) return;
      fijar([
        ...actual.current,
        { id: nuevoId(), rol: "asistente", texto: r.respuesta, tipo: r.tipo, fuentes: r.fuentes },
      ]);
      setRespuestaNueva(r.respuesta);
    } catch (e) {
      // Cancelada a propósito (nueva conversación o salida): no es un error para el estudiante
      if (control.signal.aborted) return;
      const mensaje = e instanceof ErrorApi ? e.message : new ErrorApi("interno").message;
      setError({ mensaje, pregunta });
    } finally {
      // Una consulta cancelada no debe apagar el indicador de otra posterior
      if (abortar.current === control) setPendiente(false);
    }
  }

  function nuevaConversacion() {
    abortar.current?.abort();
    setPendiente(false);
    borrarHistorial();
    actual.current = [];
    setMensajes([]);
    setError(null);
    setRespuestaNueva("");
    areaRef.current?.focus();
  }

  // Una sola región viva fuera del hilo: así cada cambio se anuncia una vez
  const anuncio = error
    ? error.mensaje
    : pendiente
      ? lento
        ? TEXTO_ARRANQUE
        : TEXTO_BUSCANDO
      : respuestaNueva;

  return (
    <div className={styles.app}>
      <header className={styles.encabezado}>
        <div className={styles.encabezadoInterno}>
          <h1 className={styles.titulo}>
            {/* Placa blanca: el logo conserva sus colores y su contraste sobre el azul del encabezado */}
            <span className={styles.placa}>
              <Image
                src={LOGO.src}
                alt="Politécnico Grancolombiano"
                width={LOGO.ancho}
                height={LOGO.alto}
                className={styles.logo}
                unoptimized
                priority
              />
            </span>{" "}
            {/* El espacio separa las palabras en el nombre accesible; en flex no ocupa lugar */}
            <span className={styles.subtitulo}>Asistente de trabajos de grado</span>
          </h1>
          {mensajes.length > 0 && (
            // Habilitado al esperar: así es la única forma de abandonar una consulta lenta
            <button type="button" className={styles.nueva} onClick={nuevaConversacion}>
              {/* En móvil se oculta "conversación" solo a la vista: el nombre accesible no cambia */}
              Nueva <span className={styles.resto}>conversación</span>
            </button>
          )}
        </div>
      </header>

      <main className={styles.principal}>
        <div className={styles.columna}>
          {mensajes.length === 0 && !pendiente && !error && <EstadoVacio onElegir={enviar} />}
          <p role="status" className="solo-lectores">
            {anuncio}
          </p>
          <div ref={hilo} aria-label="Conversación" className={styles.hilo}>
            {mensajes.map((m) => (
              <Mensaje key={m.id} mensaje={m} />
            ))}
            {pendiente && <Cargando lento={lento} />}
            {error && (
              <ErrorMensaje mensaje={error.mensaje} onReintentar={() => enviar(error.pregunta, true)} />
            )}
          </div>
          <div ref={fin} />
        </div>
      </main>

      <footer className={styles.pie}>
        <CajaPregunta onEnviar={enviar} deshabilitada={pendiente} areaRef={areaRef} />
      </footer>
    </div>
  );
}
