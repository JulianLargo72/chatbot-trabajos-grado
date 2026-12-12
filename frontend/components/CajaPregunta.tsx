"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { esTactil } from "@/lib/tactil";
import styles from "./CajaPregunta.module.css";

const MIN = 3;
const MAX = 1000;
const MOSTRAR_CONTADOR_DESDE = 900;

type Props = {
  onEnviar: (pregunta: string) => void;
  onDetener: () => void;
  deshabilitada: boolean;
  // Permite al padre devolver el foco a la caja tras enviar, reintentar o elegir un ejemplo
  areaRef?: RefObject<HTMLTextAreaElement | null>;
};

export default function CajaPregunta({ onEnviar, onDetener, deshabilitada, areaRef: externa }: Props) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState("");
  const interna = useRef<HTMLTextAreaElement>(null);
  const areaRef = externa ?? interna;

  // El textarea no es controlado: si el estudiante escribe antes de que React hidrate, React no
  // le borra el texto. El estado solo lo refleja (validación y contador).
  useEffect(() => {
    const previo = areaRef.current?.value ?? "";
    if (previo) {
      setTexto(previo);
      ajustarAltura();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar
  }, []);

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
    // El valor del DOM es la fuente de verdad: el navegador puede restaurarlo sin pasar por React
    const valor = (areaRef.current?.value ?? texto).trim();
    if (valor.length < MIN) {
      setAviso(`Escribe al menos ${MIN} caracteres para enviar tu pregunta.`);
      return;
    }
    onEnviar(valor);
    if (areaRef.current) areaRef.current.value = "";
    setTexto("");
    setAviso("");
    // El textarea ya vacío vuelve a su altura mínima en el siguiente pintado
    requestAnimationFrame(ajustarAltura);
  }

  function alPulsarTecla(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // isComposing evita enviar al confirmar una tilde o un teclado con IME. En pantallas táctiles
    // Enter hace salto de línea y se envía con el botón.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !esTactil()) {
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
        {/* Un solo botón: al esperar pasa a Detener sin perder el foco */}
        <button
          type={deshabilitada ? "button" : "submit"}
          className={styles.boton}
          data-detener={deshabilitada || undefined}
          disabled={excedido && !deshabilitada}
          onClick={deshabilitada ? onDetener : undefined}
        >
          {deshabilitada ? "Detener" : "Enviar"}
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
