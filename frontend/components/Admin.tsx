"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ErrorAdmin, consultarCalificaciones, reindexar, type TipoErrorAdmin } from "@/lib/admin";
import type { ListaCalificaciones, ResultadoIngesta } from "@/lib/tipos";
import styles from "./Admin.module.css";

const mensajeDe = (e: unknown) => (e instanceof ErrorAdmin ? e.message : new ErrorAdmin("interno").message);
const tipoDe = (e: unknown): TipoErrorAdmin => (e instanceof ErrorAdmin ? e.tipo : "interno");

const fecha = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });

const ETIQUETA_TIPO = {
  respondida: "Respondida",
  sin_informacion: "Sin información",
  fuera_de_dominio: "Fuera de dominio",
} as const;

/**
 * La clave solo vive en este estado de React: no se guarda en el navegador y desaparece al
 * recargar o al cerrar la sesión. Se valida al entrar pidiendo las calificaciones.
 */
export default function Admin() {
  const [clave, setClave] = useState<string | null>(null);
  const [datos, setDatos] = useState<ListaCalificaciones | null>(null);
  const [verificando, setVerificando] = useState(false);
  const [errorEntrada, setErrorEntrada] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [reindexando, setReindexando] = useState(false);
  const [ingesta, setIngesta] = useState<ResultadoIngesta | null>(null);
  const [errorIngesta, setErrorIngesta] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  // Sin estado controlado: si alguien escribe antes de que la página termine de cargar, el valor se conserva
  const campo = useRef<HTMLInputElement>(null);
  // Cancela lo que esté en vuelo al cerrar la sesión o salir de la página: nada de una sesión vieja llega a la nueva
  const control = useRef(new AbortController());
  const salio = useRef(false);

  useEffect(() => {
    control.current = new AbortController();
    return () => control.current.abort();
  }, []);

  // Al entrar, el foco pasa al panel: el formulario desaparece y no debe perderse
  useEffect(() => {
    if (clave) titulo.current?.focus();
    else if (salio.current) campo.current?.focus();
  }, [clave]);

  function cerrarSesion(aviso: string | null = null) {
    control.current.abort();
    control.current = new AbortController();
    salio.current = true;
    setClave(null);
    setDatos(null);
    setIngesta(null);
    setErrorLista(null);
    setErrorIngesta(null);
    setErrorEntrada(aviso);
  }

  async function entrar(e: FormEvent) {
    e.preventDefault();
    const candidata = campo.current?.value.trim() ?? "";
    if (!candidata || verificando) return;
    setVerificando(true);
    setErrorEntrada(null);
    try {
      const lista = await consultarCalificaciones(candidata, 0, control.current.signal);
      setDatos(lista);
      setClave(candidata);
    } catch (err) {
      if (!control.current.signal.aborted) setErrorEntrada(mensajeDe(err));
    } finally {
      setVerificando(false);
    }
  }

  // Una clave rechazada a mitad de la sesión cierra la sesión: ya no sirve
  function alFallar(err: unknown, mostrar: (mensaje: string) => void) {
    if (tipoDe(err) === "clave") cerrarSesion(mensajeDe(err));
    else mostrar(mensajeDe(err));
  }

  async function actualizar(desplazamiento: number) {
    if (!clave || cargandoMas) return;
    const { signal } = control.current;
    setCargandoMas(true);
    setErrorLista(null);
    try {
      const nueva = await consultarCalificaciones(clave, desplazamiento, signal);
      if (signal.aborted) return;
      setDatos((previa) =>
        desplazamiento === 0 || !previa
          ? nueva
          : {
              resumen: nueva.resumen,
              // Si llegaron calificaciones nuevas mientras tanto, la página se corre y repite algunas
              calificaciones: [
                ...previa.calificaciones,
                ...nueva.calificaciones.filter((c) => !previa.calificaciones.some((v) => v.id === c.id)),
              ],
            },
      );
    } catch (err) {
      if (!signal.aborted) alFallar(err, setErrorLista);
    } finally {
      if (!signal.aborted) setCargandoMas(false);
    }
  }

  async function ejecutarReindexado() {
    if (!clave || reindexando) return;
    const { signal } = control.current;
    setReindexando(true);
    setErrorIngesta(null);
    setIngesta(null);
    try {
      const resultado = await reindexar(clave, signal);
      if (!signal.aborted) setIngesta(resultado);
    } catch (err) {
      if (!signal.aborted) alFallar(err, setErrorIngesta);
    } finally {
      if (!signal.aborted) setReindexando(false);
    }
  }

  if (!clave || !datos) {
    return (
      <>
        <h2 className={styles.titulo}>Administración</h2>
        <form className={styles.formulario} onSubmit={entrar}>
          <label htmlFor="clave-admin" className={styles.etiqueta}>
            Clave de administrador
          </label>
          <input
            id="clave-admin"
            className={styles.campo}
            type="password"
            autoComplete="new-password"
            autoCapitalize="off"
            spellCheck={false}
            required
            ref={campo}
            aria-describedby={errorEntrada ? "ayuda-clave error-clave" : "ayuda-clave"}
            aria-invalid={errorEntrada ? true : undefined}
          />
          <p id="ayuda-clave" className={styles.ayuda}>
            La clave no se guarda en este navegador: se pide de nuevo cada vez que abres la página.
          </p>
          <button type="submit" className={styles.boton} disabled={verificando}>
            {verificando ? "Verificando…" : "Entrar"}
          </button>
          {errorEntrada && (
            <p id="error-clave" className={styles.error} role="alert">
              {errorEntrada}
            </p>
          )}
        </form>
      </>
    );
  }

  const { resumen, calificaciones } = datos;
  return (
    <>
      <div className={styles.cabecera}>
        <h2 ref={titulo} tabIndex={-1} className={styles.titulo}>
          Administración
        </h2>
        <button type="button" className={styles.secundario} onClick={() => cerrarSesion()}>
          Cerrar sesión
        </button>
      </div>

      <section aria-labelledby="titulo-calificaciones" className={styles.seccion}>
        <h3 id="titulo-calificaciones" className={styles.subtitulo}>
          Calificaciones
        </h3>
        <dl className={styles.resumen}>
          <div>
            <dt>Total</dt>
            <dd>{resumen.total}</dd>
          </div>
          <div>
            <dt>Útiles</dt>
            <dd>{resumen.utiles}</dd>
          </div>
          <div>
            <dt>No útiles</dt>
            <dd>{resumen.no_utiles}</dd>
          </div>
        </dl>
        <p className={styles.ayuda}>
          Las calificaciones se guardan en el disco del servidor. Con el plan gratuito de Render se pierden
          cuando el servicio se duerme o se publica una versión nueva.
        </p>
        <button
          type="button"
          className={styles.secundario}
          disabled={cargandoMas}
          onClick={() => actualizar(0)}
        >
          Actualizar
        </button>
        {errorLista && (
          <p className={styles.error} role="alert">
            {errorLista}
          </p>
        )}

        {calificaciones.length === 0 ? (
          <p>Todavía no hay calificaciones. Aparecerán cuando los estudiantes califiquen una respuesta.</p>
        ) : (
          <ul className={styles.lista}>
            {calificaciones.map((c) => (
              <li key={c.id} className={styles.tarjeta}>
                <div className={styles.meta}>
                  <span className={c.util ? styles.util : styles.noUtil}>{c.util ? "Útil" : "No útil"}</span>
                  <span>{ETIQUETA_TIPO[c.tipo]}</span>
                  <time dateTime={c.creada_en}>{fecha(c.creada_en)}</time>
                </div>
                <p className={styles.pregunta}>{c.pregunta}</p>
                <details>
                  <summary>Ver respuesta</summary>
                  <p className={styles.respuesta}>{c.respuesta}</p>
                  {c.fuentes.length > 0 && (
                    <p className={styles.ayuda}>
                      Fuentes: {c.fuentes.map((f) => `${f.nombre}, p. ${f.pagina}`).join("; ")}
                    </p>
                  )}
                </details>
              </li>
            ))}
          </ul>
        )}
        {calificaciones.length < resumen.total && (
          <button
            type="button"
            className={styles.secundario}
            disabled={cargandoMas}
            onClick={() => actualizar(calificaciones.length)}
          >
            {cargandoMas ? "Cargando…" : "Ver más"}
          </button>
        )}
      </section>

      <section aria-labelledby="titulo-indice" className={styles.seccion}>
        <h3 id="titulo-indice" className={styles.subtitulo}>
          Índice de documentos
        </h3>
        <p>
          Procesa solo los PDF nuevos o modificados de <code>data/corpus</code>. Usa la cuota de Gemini para
          generar los vectores.
        </p>
        <button type="button" className={styles.boton} disabled={reindexando} onClick={ejecutarReindexado}>
          {reindexando ? "Reindexando…" : "Reindexar documentos"}
        </button>
        {/* Siempre montada, para que los lectores de pantalla anuncien los cambios de su texto */}
        <p role="status" aria-busy={reindexando} className={styles.estado}>
          {reindexando
            ? "Reindexando. Puede tardar un par de minutos."
            : ingesta
              ? `${ingesta.verificacion_ok ? "Listo." : "Terminó, pero la verificación del índice falló."} ${ingesta.documentos} documentos, ${ingesta.paginas} páginas, ${ingesta.fragmentos} fragmentos y ${ingesta.vectores} vectores en ${ingesta.segundos.toFixed(1)} s.`
              : ""}
        </p>
        {errorIngesta && (
          <p className={styles.error} role="alert">
            {errorIngesta}
          </p>
        )}
      </section>
    </>
  );
}
