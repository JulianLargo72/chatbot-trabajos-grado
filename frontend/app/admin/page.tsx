import type { Metadata } from "next";
import Admin from "@/components/Admin";
import Encabezado from "@/components/Encabezado";
import styles from "./admin.module.css";

export const metadata: Metadata = {
  title: "Administración · Asistente de trabajos de grado",
  // Página interna: que los buscadores no la listen
  robots: { index: false, follow: false },
};

export default function PaginaAdmin() {
  return (
    <div className={styles.pagina}>
      <Encabezado volver />
      <main className={styles.principal}>
        <div className={styles.columna}>
          <Admin />
        </div>
      </main>
    </div>
  );
}
