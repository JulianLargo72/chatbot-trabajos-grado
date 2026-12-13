"use client";

import { useEffect, useRef, useState } from "react";
import { ErrorApi, despertarBackend, enviarPregunta } from "@/lib/api";
import { aTextoPlano } from "@/lib/textoPlano";
import { borrarHistorial, guardarHistorial, leerHistorial } from "@/lib/historial";
import { esTactil } from "@/lib/tactil";
import type { MensajeChat, Valoracion } from "@/lib/tipos";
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
const TEXTO_ARRANQUE = `${TEXTO_BUSCANDO} Estamos activando el asistente. La primera consulta puede tardar hasta un minuto y medio.`;

const nuevoId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function Chat() {
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [pendiente, setPendiente] = useState(false);
  const [error, setError] = useState<{ mensaje: string; pregunta: string } | null>(null);
  // Espejo de `mensajes` para que una respuesta tardía parta de la lista vigente, no de una vieja
  const actual = useRef<MensajeChat[]>([]);
  const principal = useRef<HTMLElement>(null);
  const hilo = useRef<HTMLDivElement>(null);
  const abortar = useRef<AbortController | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [lento, setLento] = useState(false);
  const { compacto, teclado, minimo } = useAltoVisible();
  const [respuestaNueva, setRespuestaNueva] = useState("");
  // Qué se mostró la última vez que se desplazó: calificar una respuesta no cambia el hilo, no debe moverlo
  const vistaDesplazada = useRef("");

  // El historial se lee tras montar: en el servidor no hay sessionStorage
  useEffect(() => {
    const guardado = leerHistorial();
    actual.current = guardado;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza con sessionStorage, solo disponible en el navegador
    setMensajes(guardado);
    const ultimo = guardado.at(-1);
    if (ultimo?.rol === "usuario") {
      setError({ mensaje: "Tu última pregunta no alcanzó a responderse.", pregunta: ultimo.texto });
    }
  }, []);

  useEffect(() => () => abortar.current?.abort(), []);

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
    const vista = `${mensajes.length}|${mensajes.at(-1)?.id}|${pendiente}|${error?.mensaje}`;
    if (vista === vistaDesplazada.current) return;
    vistaDesplazada.current = vista;
    if (mensajes.length === 0 && !pendiente && !error) {
      contenedor.scrollTo({ top: 0 });
      return;
    }
    // Se desplaza solo `main` (scrollIntoView movería también la página), sin animación (un
    // desplazamiento suave en curso no se cancela y deja `main` fuera de lugar) y con offsetTop, que
    // ignora el translateY de la animación de entrada del mensaje.
    const alInicio = mensajes.at(-1)?.rol === "asistente" && !pendiente && !error;
    const ultimo = hilo.current?.lastElementChild;
    const top = alInicio && ultimo instanceof HTMLElement ? ultimo.offsetTop : contenedor.scrollHeight;
    contenedor.scrollTo({ top });
  }, [mensajes, pendiente, error]);

  // En pantallas táctiles el foco sale de la caja para cerrar el teclado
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
    devolverFoco();
    // Al reintentar la pregunta ya está en el historial; si se envía otra, la anterior sin respuesta se descarta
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
      if (control.signal.aborted) return;
      const mensaje = e instanceof ErrorApi ? e.message : new ErrorApi("interno").message;
      setError({ mensaje, pregunta });
    } finally {
      // Una consulta cancelada no debe apagar el indicador de la siguiente
      if (abortar.current === control) setPendiente(false);
    }
  }

  function marcarCalificada(id: string, valoracion: Valoracion) {
    fijar(actual.current.map((m) => (m.id === id && m.rol === "asistente" ? { ...m, valoracion } : m)));
  }

  // El mensaje se vacía un instante para que se anuncie aunque repita el anterior
  function anunciar(texto: string) {
    setRespuestaNueva("");
    queueMicrotask(() => setRespuestaNueva(texto));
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
      : aTextoPlano(respuestaNueva);

  return (
    <div className={styles.app} data-teclado={teclado || undefined} data-minimo={minimo || undefined}>
      <Encabezado
        compacto={compacto}
        oculto={minimo}
        onNueva={mensajes.length > 0 ? nuevaConversacion : undefined}
      />

      <main ref={principal} className={styles.principal}>
        <div className={styles.columna}>
          {mensajes.length === 0 && !pendiente && !error && <EstadoVacio onElegir={enviar} />}
          <p role="status" className="solo-lectores">
            {anuncio}
          </p>
          <div ref={hilo} role="region" aria-label="Conversación" tabIndex={-1} className={styles.hilo}>
            {mensajes.map((m, i) => {
              const anterior = mensajes[i - 1];
              return (
                <Mensaje
                  key={m.id}
                  mensaje={m}
                  pregunta={anterior?.rol === "usuario" ? anterior.texto : undefined}
                  onCalificada={marcarCalificada}
                  onAviso={anunciar}
                />
              );
            })}
            {pendiente && <Cargando lento={lento} />}
            {error && (
              <ErrorMensaje mensaje={error.mensaje} onReintentar={() => enviar(error.pregunta, true)} />
            )}
          </div>
        </div>
      </main>

      <footer className={styles.pie}>
        <CajaPregunta
          onEnviar={enviar}
          onDetener={detener}
          deshabilitada={pendiente}
          areaRef={areaRef}
          minima={minimo}
        />
      </footer>
    </div>
  );
}
