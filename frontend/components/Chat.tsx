"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ErrorApi, despertarBackend, enviarPregunta } from "@/lib/api";
import { borrarHistorial, guardarHistorial, leerHistorial } from "@/lib/historial";
import { esTactil } from "@/lib/tactil";
import type { MensajeChat } from "@/lib/tipos";
import { useAltoVisible } from "@/lib/useAltoVisible";
import Cargando from "./Cargando";
import CajaPregunta from "./CajaPregunta";
import Encabezado from "./Encabezado";
import ErrorMensaje from "./ErrorMensaje";
import EstadoVacio from "./EstadoVacio";
import Mensaje from "./Mensaje";
import styles from "./Chat.module.css";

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
  const principal = useRef<HTMLElement>(null);
  const hilo = useRef<HTMLDivElement>(null);
  const abortar = useRef<AbortController | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [lento, setLento] = useState(false);
  const { compacto } = useAltoVisible();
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
    const contenedor = principal.current;
    if (!contenedor) return;
    // El estado vacío empieza arriba, también tras "Nueva conversación"
    if (mensajes.length === 0 && !pendiente && !error) {
      contenedor.scrollTo({ top: 0 });
      return;
    }
    // Una respuesta nueva se lee desde su primera línea; la carga y el error, al final.
    // Se desplaza solo `main`: scrollIntoView movería también la página.
    const alInicio = mensajes.at(-1)?.rol === "asistente" && !pendiente && !error;
    const ultimo = hilo.current?.lastElementChild;
    // offsetTop ignora la animación de entrada del mensaje (translateY); main es su offsetParent
    const top = alInicio && ultimo instanceof HTMLElement ? ultimo.offsetTop : contenedor.scrollHeight;
    // Sin animación: un desplazamiento suave en curso no se cancela y deja a main fuera de lugar si la
    // conversación cambia antes de que termine (por ejemplo, al pulsar "Nueva conversación")
    contenedor.scrollTo({ top });
  }, [mensajes, pendiente, error]);

  // En pantallas táctiles el teclado se cierra al enviar: el foco pasa a la conversación
  function devolverFoco() {
    if (esTactil()) {
      areaRef.current?.blur();
      hilo.current?.focus({ preventScroll: true });
    } else {
      areaRef.current?.focus();
    }
  }

  function fijar(siguiente: MensajeChat[]) {
    actual.current = siguiente;
    setMensajes(siguiente);
    guardarHistorial(siguiente);
  }

  async function enviar(pregunta: string, reintento = false) {
    setError(null);
    setRespuestaNueva("");
    // Elegir un ejemplo, pulsar Enviar o Reintentar no deben dejar el foco en el body
    devolverFoco();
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

  function detener() {
    abortar.current?.abort();
    setPendiente(false);
    const ultimo = actual.current.at(-1);
    if (ultimo?.rol === "usuario") {
      setError({ mensaje: "Detuviste la consulta. Puedes reintentarla.", pregunta: ultimo.texto });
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
    devolverFoco();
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
      <Encabezado compacto={compacto} onNueva={mensajes.length > 0 ? nuevaConversacion : undefined} />

      <main ref={principal} className={styles.principal}>
        <div className={styles.columna}>
          {mensajes.length === 0 && !pendiente && !error && <EstadoVacio onElegir={enviar} />}
          <p role="status" className="solo-lectores">
            {anuncio}
          </p>
          <div ref={hilo} role="region" aria-label="Conversación" tabIndex={-1} className={styles.hilo}>
            {mensajes.map((m) => (
              <Mensaje key={m.id} mensaje={m} />
            ))}
            {pendiente && <Cargando lento={lento} />}
            {error && (
              <ErrorMensaje mensaje={error.mensaje} onReintentar={() => enviar(error.pregunta, true)} />
            )}
          </div>
        </div>
      </main>

      <footer className={styles.pie}>
        <CajaPregunta onEnviar={enviar} onDetener={detener} deshabilitada={pendiente} areaRef={areaRef} />
        <p className={styles.creditos}>
          <Link href="/creditos">Créditos</Link>
        </p>
      </footer>
    </div>
  );
}
