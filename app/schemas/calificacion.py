"""Contrato de las calificaciones de respuestas (HU14)."""

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.chat import TipoRespuesta

# Topes de tamaño: el endpoint es público y lo que recibe se guarda en la base de datos.
MAX_PREGUNTA = 1000
MAX_RESPUESTA = 8000
MAX_FUENTES = 10


class FuenteCalificada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    documento: str = Field(max_length=200)
    nombre: str = Field(max_length=200)
    pagina: str = Field(max_length=20)
    puntaje: float = Field(ge=0.0, le=1.0)


class CalificacionRequest(BaseModel):
    """Una respuesta del asistente con la valoración del estudiante. No lleva datos personales."""

    model_config = ConfigDict(extra="forbid")

    pregunta: str = Field(min_length=3, max_length=MAX_PREGUNTA)
    respuesta: str = Field(min_length=1, max_length=MAX_RESPUESTA)
    fuentes: list[FuenteCalificada] = Field(default_factory=list, max_length=MAX_FUENTES)
    tipo: TipoRespuesta
    util: bool = Field(description="true si la respuesta le fue útil; false si no.")

    @field_validator("pregunta")
    @classmethod
    def _sin_espacios_sobrantes(cls, valor: str) -> str:
        valor = " ".join(valor.split())
        if len(valor) < 3:
            raise ValueError("La pregunta debe tener al menos 3 caracteres.")
        return valor


class CalificacionRegistrada(BaseModel):
    id: int
    creada_en: str = Field(description="Fecha y hora UTC en formato ISO 8601.")
    pregunta: str
    respuesta: str
    fuentes: list[FuenteCalificada]
    tipo: TipoRespuesta
    util: bool


class ResumenCalificaciones(BaseModel):
    total: int
    utiles: int
    no_utiles: int


class ListaCalificaciones(BaseModel):
    resumen: ResumenCalificaciones
    calificaciones: list[CalificacionRegistrada]
