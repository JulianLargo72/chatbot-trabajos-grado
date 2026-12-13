"use client";

import styles from "./Cargando.module.css";

// `lento` lo decide Chat (que también lo anuncia): el servicio gratuito se duerme sin uso
export default function Cargando({ lento }: { lento: boolean }) {
  return (
    <div className={styles.fila}>
      <div className={styles.burbuja}>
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
              Estamos activando el asistente. La primera consulta puede tardar hasta un minuto y medio.
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
