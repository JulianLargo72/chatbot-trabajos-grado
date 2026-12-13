import Image from "next/image";
import styles from "./Encabezado.module.css";

// Ancho y alto solo fijan la proporción del logo: el tamaño lo da el CSS.
export const LOGO = { src: "/logo-politecnico-grancolombiano.png", ancho: 1302, alto: 800 };

type Props = {
  compacto?: boolean;
  oculto?: boolean;
  onNueva?: () => void;
};

export default function Encabezado({ compacto = false, oculto = false, onNueva }: Props) {
  return (
    <header className={styles.encabezado} data-compacto={compacto || undefined} hidden={oculto}>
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
      </div>
    </header>
  );
}
