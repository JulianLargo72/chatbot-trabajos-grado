import ReactMarkdown from "react-markdown";
import type { MensajeChat } from "@/lib/tipos";
import styles from "./Mensaje.module.css";

// react-markdown no interpreta HTML crudo (no se usa rehype-raw), así que no hay vía de XSS
export default function Mensaje({ mensaje }: { mensaje: MensajeChat }) {
  if (mensaje.rol === "usuario") {
    return (
      <div className={`${styles.fila} ${styles.filaUsuario}`}>
        <div className={styles.usuario}>
          <span className="solo-lectores">Tú:</span>
          <p className={styles.textoUsuario}>{mensaje.texto}</p>
        </div>
      </div>
    );
  }
  return (
    <div className={styles.fila}>
      <div className={styles.asistente}>
        <span className="solo-lectores">Asistente:</span>
        <div className={styles.markdown}>
          <ReactMarkdown>{mensaje.texto}</ReactMarkdown>
        </div>
      </div>
    </div>
  );
}
