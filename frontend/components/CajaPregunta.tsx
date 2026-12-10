"use client";

import { useRef, useState, type RefObject } from "react";
import styles from "./CajaPregunta.module.css";

const MIN = 3;
const MAX = 1000;
const MOSTRAR_CONTADOR_DESDE = 900;

type Props = {
  onEnviar: (pregunta: string) => void;
  deshabilitada: boolean;
  // Permite al padre devolver el foco a la caja tras enviar, reintentar o elegir un ejemplo
  areaRef?: RefObject<HTMLTextAreaElement | null>;
};

export default function CajaPregunta({ onEnviar, deshabilitada, areaRef: externa }: Props) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState("");
  const interna = useRef<HTMLTextAreaElement>(null);
  const areaRef = externa ?? interna;

  const largo = texto.trim().length;
  const excedido = texto.length > MAX;
  const mensaje = excedido ? `La pregunta no puede pasar de ${MAX} caracteres.` : aviso;

  function ajustarAltura() {
    const area = areaRef.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  }

  function enviar() {
    if (deshabilitada || excedido) return;
    if (largo < MIN) {
      setAviso(`Escribe al menos ${MIN} caracteres para enviar tu pregunta.`);
      return;
    }
    onEnviar(texto.trim());
    setTexto("");
    setAviso("");
    // El textarea ya vacío vuelve a su altura mínima en el siguiente pintado
    requestAnimationFrame(ajustarAltura);
  }

  function alPulsarTecla(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // isComposing evita enviar al confirmar una tilde o un teclado con IME
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      enviar();
    }
  }

  return (
    <form
      className={styles.caja}
      onSubmit={(e) => {
        e.preventDefault();
        enviar();
      }}
    >
      <div className={styles.campo}>
        <label htmlFor="pregunta" className={styles.etiqueta}>
          Tu pregunta
        </label>
        <textarea
          id="pregunta"
          ref={areaRef}
          className={styles.area}
          rows={1}
          value={texto}
          readOnly={deshabilitada}
          placeholder="Escribe tu pregunta"
          aria-describedby={mensaje ? "pregunta-mensaje" : undefined}
          aria-invalid={excedido || !!aviso}
          onChange={(e) => {
            setTexto(e.target.value);
            setAviso("");
            ajustarAltura();
          }}
          onKeyDown={alPulsarTecla}
        />
        {/* aria-disabled (no disabled) al esperar: el botón no pierde el foco; enviar() ya bloquea */}
        <button
          type="submit"
          className={styles.boton}
          disabled={excedido}
          aria-disabled={deshabilitada || undefined}
        >
          Enviar
        </button>
      </div>
      <div className={styles.pie}>
        <p id="pregunta-mensaje" aria-live="polite" className={styles.mensaje}>
          {mensaje}
        </p>
        {texto.length >= MOSTRAR_CONTADOR_DESDE && (
          <p className={excedido ? styles.contadorExcedido : styles.contador}>
            {texto.length} / {MAX}
          </p>
        )}
      </div>
      <p className={styles.ayuda}>Enter envía · Shift+Enter agrega un salto de línea</p>
    </form>
  );
}
