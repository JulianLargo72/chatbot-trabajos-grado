"""Registro de los documentos del corpus (``data/corpus/documentos.json``).

El registro le da a cada PDF un nombre legible para las citas, su versión y su procedencia,
sin tocar el código: para agregar un documento basta con copiar el PDF en ``data/corpus``,
añadir su entrada al registro y reindexar (``python -m app.cli ingest`` o
``POST /api/admin/ingest``). Un PDF sin entrada se sigue indexando y se cita con un nombre
derivado del archivo.
"""

import json
import logging
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError, model_validator

logger = logging.getLogger(__name__)

ARCHIVO_REGISTRO = "documentos.json"


class DocumentoCorpus(BaseModel):
    archivo: str = Field(min_length=1, description="Nombre del PDF dentro de data/corpus.")
    nombre: str = Field(min_length=1, description="Nombre legible que se usa en las citas.")
    version: str = ""
    procedencia: str = ""


class RegistroCorpus(BaseModel):
    documentos: list[DocumentoCorpus] = Field(default_factory=list)

    @model_validator(mode="after")
    def _archivos_unicos(self) -> "RegistroCorpus":
        archivos = [d.archivo.lower() for d in self.documentos]
        repetidos = sorted({a for a in archivos if archivos.count(a) > 1})
        if repetidos:
            raise ValueError(f"Archivos repetidos en el registro: {repetidos}")
        return self

    def nombre(self, archivo: str) -> str:
        """Nombre legible del documento; si no está registrado, se deriva del archivo."""
        clave = archivo.lower()
        for doc in self.documentos:
            if doc.archivo.lower() == clave:
                return doc.nombre
        return nombre_por_defecto(archivo)

    def sin_registrar(self, archivos: list[str]) -> list[str]:
        """Archivos del corpus que no tienen entrada en el registro."""
        registrados = {d.archivo.lower() for d in self.documentos}
        return [a for a in archivos if a.lower() not in registrados]


def nombre_por_defecto(archivo: str) -> str:
    """``Guia_de_Estilo_limpio.pdf`` -> ``Guia de Estilo``."""
    base = archivo.rsplit(".", 1)[0]
    if base.lower().endswith("_limpio"):
        base = base[: -len("_limpio")]
    return base.replace("_", " ").strip() or archivo


def cargar_registro(corpus_dir: Path) -> RegistroCorpus:
    """Lee el registro del corpus. Si no existe, devuelve un registro vacío."""
    ruta = Path(corpus_dir) / ARCHIVO_REGISTRO
    if not ruta.exists():
        logger.warning("No hay registro de documentos", extra={"ruta": str(ruta)})
        return RegistroCorpus()
    try:
        return RegistroCorpus.model_validate(json.loads(ruta.read_text(encoding="utf-8")))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise ValueError(f"El registro {ruta} no es válido: {exc}") from exc
