import styles from "./ErrorMensaje.module.css";

type Props = { mensaje: string; onReintentar: () => void };

export default function ErrorMensaje({ mensaje, onReintentar }: Props) {
  return (
    <div className={styles.fila}>
      <div className={styles.error} role="alert">
        <p className={styles.texto}>{mensaje}</p>
        <button type="button" className={styles.reintentar} onClick={onReintentar}>
          Reintentar
        </button>
      </div>
    </div>
  );
}
