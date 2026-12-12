import type { Metadata } from "next";
import Encabezado from "@/components/Encabezado";
import styles from "./creditos.module.css";

export const metadata: Metadata = {
  title: "Créditos · Asistente de trabajos de grado",
};

export default function Creditos() {
  return (
    <div className={styles.pagina}>
      <Encabezado volver />
      <main className={styles.principal}>
        <div className={styles.columna}>
          <h2 className={styles.titulo}>Créditos</h2>
          <p>Proyecto de grado de Ingeniería de Software, Politécnico Grancolombiano.</p>

          <h3 className={styles.subtitulo}>Logo</h3>
          <p>
            Logo del Politécnico Grancolombiano. Autor: Institución Universitaria Politécnico
            Grancolombiano. Fuente:{" "}
            <a
              href="https://commons.wikimedia.org/wiki/File:Logo_del_Polit%C3%A9cnico_Grancolombiano.svg"
              target="_blank"
              rel="noopener noreferrer"
            >
              Wikimedia Commons
            </a>
            . Licencia:{" "}
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              CC BY-SA 4.0
            </a>
            . Se usa sin modificaciones, en la versión PNG que Wikimedia genera a partir del SVG original.
          </p>
        </div>
      </main>
    </div>
  );
}
