import type { Metadata } from "next";
import Link from "next/link";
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
      <Encabezado />
      <main className={styles.principal}>
        <div className={styles.columna}>
          <Link href="/" className={styles.volver}>
            Volver al asistente
          </Link>
          <Admin />
        </div>
      </main>
    </div>
  );
}
