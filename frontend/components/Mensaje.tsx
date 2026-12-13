import ReactMarkdown from "react-markdown";
import type { MensajeChat, Valoracion } from "@/lib/tipos";
import { esEnlaceConfiable } from "@/lib/enlaces";
import Calificar from "./Calificar";
import Fuentes from "./Fuentes";
import styles from "./Mensaje.module.css";

// react-markdown no interpreta HTML crudo (no se usa rehype-raw), así que no hay vía de XSS
type Props = {
  mensaje: MensajeChat;
  /** Pregunta a la que responde el mensaje; sin ella (o sin `onCalificada`) no se ofrece calificar. */
  pregunta?: string;
  onCalificada?: (id: string, valoracion: Valoracion) => void;
  /** Avisa a la región viva de la pantalla (los errores de calificar no se anuncian dentro del hilo). */
  onAviso?: (texto: string) => void;
};

export default function Mensaje({ mensaje, pregunta, onCalificada, onAviso }: Props) {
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

  const markdown = (
    <div className={styles.markdown}>
      <ReactMarkdown
        // Imágenes (rastreo) y títulos (jerarquía falsa en el hilo) no tienen sentido en una respuesta
        disallowedElements={["img", "h1", "h2", "h3", "h4", "h5", "h6"]}
        unwrapDisallowed
        components={{
          a: ({ href, children }) =>
            esEnlaceConfiable(href) ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children} <span className="solo-lectores">(se abre en otra pestaña)</span>
              </a>
            ) : (
              // Un enlace de otro dominio no se puede abrir con un clic: se muestra su dirección real
              <span>
                {children}
                {href ? ` (${href})` : ""}
              </span>
            ),
        }}
      >
        {mensaje.texto}
      </ReactMarkdown>
    </div>
  );

  // sin_informacion y fuera_de_dominio son respuestas válidas, no errores: nota neutra y sin fuentes
  if (mensaje.tipo !== "respondida") {
    return (
      <div className={styles.fila}>
        <div className={styles.nota}>
          <span className="solo-lectores">Asistente:</span>
          <svg className={styles.icono} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10 9v5M10 6.25v.01" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
          <div className={styles.cuerpoNota}>
            {markdown}
            {pregunta && onCalificada && (
              <Calificar
                mensaje={mensaje}
                pregunta={pregunta}
                onCalificada={onCalificada}
                onAviso={onAviso}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.fila}>
      <div className={styles.asistente}>
        <span className="solo-lectores">Asistente:</span>
        {markdown}
        <Fuentes fuentes={mensaje.fuentes} />
        {pregunta && onCalificada && (
          <Calificar mensaje={mensaje} pregunta={pregunta} onCalificada={onCalificada} onAviso={onAviso} />
        )}
      </div>
    </div>
  );
}
