"use client";

import { useEffect, useState } from "react";
import styles from "./Cargando.module.css";

const AVISO_ARRANQUE_MS = 8_000;

export default function Cargando() {
  const [lento, setLento] = useState(false);

  // El servicio gratuito se duerme sin uso: si tarda, se explica por qué
  useEffect(() => {
    const t = setTimeout(() => setLento(true), AVISO_ARRANQUE_MS);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className={styles.fila}>
      <div className={styles.burbuja} role="status">
        <span className={styles.puntos} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span>
          Buscando en los formatos…
          {lento && (
            <span className={styles.aviso}>
              {" "}
              Estamos activando el asistente. La primera consulta puede tardar hasta un minuto.
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
