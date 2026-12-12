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

export type MensajeAsistente = {
  id: string;
  rol: "asistente";
  texto: string;
  tipo: TipoRespuesta;
  fuentes: Fuente[];
};

export type MensajeChat = MensajeUsuario | MensajeAsistente;
