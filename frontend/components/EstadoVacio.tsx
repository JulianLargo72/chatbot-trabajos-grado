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
        Responde con base en los formatos oficiales de anteproyecto y de proyecto de grado del Politécnico
        Grancolombiano, e indica de qué documento y página sale cada respuesta.
      </p>
      <p id="sugerencia-vacio" className={styles.sugerencia}>
        Prueba con una de estas preguntas:
      </p>
      <ul className={styles.lista} aria-labelledby="sugerencia-vacio">
        {PREGUNTAS_EJEMPLO.map((pregunta) => (
          <li key={pregunta}>
            <button type="button" className={styles.ejemplo} onClick={() => onElegir(pregunta)}>
              {pregunta}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
