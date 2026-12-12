import styles from "./EstadoVacio.module.css";

export const PREGUNTAS_EJEMPLO = [
  "¿Cuál es la extensión máxima del resumen?",
  "¿Qué secciones tiene el anteproyecto?",
  "¿Qué norma de citación se debe usar?",
];

export default function EstadoVacio({ onElegir }: { onElegir: (pregunta: string) => void }) {
  return (
    <section className={styles.vacio} aria-labelledby="titulo-vacio">
      <h2 id="titulo-vacio" className={styles.titulo}>
        Resuelve tus dudas sobre el formato del trabajo de grado
      </h2>
      <p className={styles.texto}>
        Responde con lo que dicen los formatos oficiales de anteproyecto y de proyecto de grado del
        Politécnico Grancolombiano, que son la base de los trabajos de grado de todos los programas
        de la institución, e indica de qué documento y página sale cada respuesta.
      </p>
      <p className={styles.sugerencia}>Prueba con una de estas preguntas:</p>
      <ul className={styles.lista}>
        {PREGUNTAS_EJEMPLO.map((pregunta) => (
          <li key={pregunta}>
            <button type="button" className={styles.ejemplo} onClick={() => onElegir(pregunta)}>
              {pregunta}
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.creditos}>
        Proyecto de grado de Ingeniería de Software. Logo: Institución Universitaria Politécnico
        Grancolombiano,{" "}
        <a
          href="https://commons.wikimedia.org/wiki/File:Logo_del_Polit%C3%A9cnico_Grancolombiano.svg"
          target="_blank"
          rel="noopener noreferrer"
        >
          CC BY-SA 4.0, vía Wikimedia Commons
        </a>
        .
      </p>
    </section>
  );
}
