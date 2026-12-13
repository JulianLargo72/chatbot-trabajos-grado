export type TipoRespuesta = "respondida" | "sin_informacion" | "fuera_de_dominio";

export type Fuente = {
  documento: string;
  nombre: string;
  pagina: string;
  puntaje: number;
};

export type RespuestaChat = {
  respuesta: string;
  fuentes: Fuente[];
  tipo: TipoRespuesta;
};

export type MensajeUsuario = { id: string; rol: "usuario"; texto: string };

export type Valoracion = "util" | "no_util";

export type MensajeAsistente = {
  id: string;
  rol: "asistente";
  texto: string;
  tipo: TipoRespuesta;
  fuentes: Fuente[];
  /** Presente cuando el estudiante ya calificó la respuesta. */
  valoracion?: Valoracion;
};

export type MensajeChat = MensajeUsuario | MensajeAsistente;

/** Calificación guardada por el backend (vista de administración). */
export type CalificacionRegistrada = {
  id: number;
  creada_en: string;
  pregunta: string;
  respuesta: string;
  fuentes: Fuente[];
  tipo: TipoRespuesta;
  util: boolean;
};

export type ListaCalificaciones = {
  resumen: { total: number; utiles: number; no_utiles: number };
  calificaciones: CalificacionRegistrada[];
};

export type ResultadoIngesta = {
  documentos: number;
  paginas: number;
  fragmentos: number;
  vectores: number;
  verificacion_ok: boolean;
  segundos: number;
};
