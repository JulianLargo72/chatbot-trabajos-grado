import type { Fuente } from "@/lib/tipos";
import styles from "./Fuentes.module.css";

export default function Fuentes({ fuentes }: { fuentes: Fuente[] }) {
  if (fuentes.length === 0) return null;
  return (
    <div className={styles.fuentes}>
      <span className={styles.titulo} aria-hidden="true">
        Fuentes
      </span>
      <ul className={styles.lista} aria-label="Fuentes">
        {fuentes.map((f, i) => (
          // Una misma página puede repetirse en dos fragmentos: el índice evita claves duplicadas
          <li key={`${f.documento}-${f.pagina}-${i}`} className={styles.etiqueta}>
            {f.nombre} · p. {f.pagina}
          </li>
        ))}
      </ul>
    </div>
  );
}
