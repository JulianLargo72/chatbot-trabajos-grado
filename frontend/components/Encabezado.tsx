import Image from "next/image";
import Link from "next/link";
import styles from "./Encabezado.module.css";

// Logo oficial (Wikimedia Commons, CC BY-SA 4.0); la atribución está en /creditos y en
// frontend/public/ATRIBUCIONES.md. Ancho y alto solo fijan la proporción: el tamaño lo da el CSS.
export const LOGO = { src: "/logo-politecnico-grancolombiano.png", ancho: 1280, alto: 728 };

type Props = {
  compacto?: boolean;
  onNueva?: () => void;
  volver?: boolean;
};

export default function Encabezado({ compacto = false, onNueva, volver = false }: Props) {
  return (
    <header className={styles.encabezado} data-compacto={compacto || undefined}>
      <div className={styles.interno}>
        <h1 className={styles.titulo}>
          <span className={styles.placa}>
            <Image
              src={LOGO.src}
              alt="Politécnico Grancolombiano"
              width={LOGO.ancho}
              height={LOGO.alto}
              className={styles.logo}
              unoptimized
              priority
            />
          </span>{" "}
          <span className={styles.subtitulo}>Asistente de trabajos de grado</span>
        </h1>
        {onNueva && (
          <button type="button" className={styles.accion} onClick={onNueva}>
            Nueva <span className={styles.resto}>conversación</span>
          </button>
        )}
        {volver && (
          <Link href="/" className={styles.accion}>
            Volver <span className={styles.resto}>al asistente</span>
          </Link>
        )}
      </div>
    </header>
  );
}
