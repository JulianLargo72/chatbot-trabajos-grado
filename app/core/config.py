"""Configuración centralizada de la aplicación.

Todos los parámetros ajustables se leen de variables de entorno o del archivo ``.env``.
Ningún valor sensible ni experimental queda fijo en el código.
"""

from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]
ThinkingLevel = Literal["minimal", "low", "medium", "high"]


class Settings(BaseSettings):
    """Parámetros de la aplicación (ver ``.env.example``)."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- Aplicación ---
    app_name: str = "Chatbot de trabajos de grado"
    log_level: LogLevel = "INFO"
    log_json: bool = True

    # --- Gemini ---
    google_api_key: SecretStr | None = None
    gemini_llm_model: str = "gemini-3.5-flash-lite"
    gemini_embedding_model: str = "gemini-embedding-001"
    # Gemini 3.x está optimizado para su temperatura por defecto (1.0); Google advierte que
    # bajarla puede causar bucles o peor desempeño. Vacío = valor por defecto del modelo.
    llm_temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    # Profundidad de razonamiento interno de Gemini 3.x. "low" reduce latencia y consumo de
    # tokens; suficiente para responder a partir de fragmentos recuperados. Vacío = por defecto.
    llm_thinking_level: ThinkingLevel | None = "low"
    llm_max_output_tokens: int = Field(default=1024, gt=0)
    # Se declara para que LlamaIndex no consulte los metadatos del modelo por red al crearlo.
    llm_context_window: int = Field(default=131072, gt=0)
    llm_timeout_seconds: int = Field(default=30, gt=0)
    # Reintentos ante errores transitorios de Gemini (el plan gratuito puede responder 429/503).
    llm_max_retries: int = Field(default=2, ge=0, le=5)

    # --- Rutas ---
    corpus_dir: Path = Path("data/corpus")
    chroma_dir: Path = Path("data/chroma")
    chroma_collection: str = "reglamentos"

    # --- Fragmentación y recuperación ---
    chunk_size: int = Field(default=512, gt=0)
    chunk_overlap: int = Field(default=64, ge=0)
    top_k: int = Field(default=3, ge=1, le=20)
    similarity_threshold: float = Field(default=0.67, ge=0.0, le=1.0)

    # --- API ---
    admin_api_key: SecretStr | None = None
    # Consultas por minuto y por IP en /api/chat; protege la cuota de Gemini. 0 lo desactiva.
    limite_chat_por_minuto: int = Field(default=30, ge=0)
    # Calificaciones por minuto y por IP en /api/feedback (no llama a Gemini; solo escribe).
    limite_calificaciones_por_minuto: int = Field(default=10, ge=0)
    # Consultas por minuto a /api/chat entre todas las IP juntas. Protege la cuota de Gemini aunque
    # alguien invente una IP distinta en cada petición (X-Forwarded-For). 0 lo desactiva.
    limite_chat_global_por_minuto: int = Field(default=60, ge=0)
    # Claves de administrador incorrectas por minuto, contadas en conjunto y no por IP. Al pasarlo,
    # las siguientes incorrectas responden 429; la clave correcta nunca se bloquea. 0 lo desactiva.
    limite_admin_fallos_por_minuto: int = Field(default=10, ge=0)
    # Base de Turso donde se guardan las calificaciones (HU14). Sin ellas, calificar y consultar
    # las calificaciones responden 503; el chat sigue funcionando.
    turso_database_url: str | None = None
    turso_auth_token: SecretStr | None = None
    # Al superar el máximo se descartan las calificaciones más antiguas.
    calificaciones_max_filas: int = Field(default=5000, ge=1)
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]
    # Vistas previas de Vercel (una URL por rama o commit): solo las del proyecto de este frontend.
    # CORS_ORIGIN_REGEX vacío la desactiva.
    cors_origin_regex: str | None = (
        r"^https://chatbot-trabajos-grado-frontend-[a-z0-9-]+-juliancito2\.vercel\.app$"
    )

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _separar_origenes(cls, valor: object) -> object:
        """Separa por comas y quita espacios y barras finales: el navegador envía el origen
        sin barra final, así que ``https://x.app/`` nunca coincidiría."""
        if isinstance(valor, str):
            origenes = [origen.strip().rstrip("/") for origen in valor.split(",")]
            return [origen for origen in origenes if origen]
        return valor

    @field_validator("turso_database_url", mode="before")
    @classmethod
    def _validar_url_de_turso(cls, valor: object) -> object:
        """Vacío es «sin configurar». Solo se admiten conexiones cifradas: el token viaja en cada
        petición y por ``http://`` quedaría a la vista."""
        if not isinstance(valor, str) or not valor.strip():
            return None
        valor = valor.strip()
        if not valor.startswith(("libsql://", "https://")):
            raise ValueError("TURSO_DATABASE_URL debe empezar por libsql:// o https://")
        return valor

    @field_validator("cors_origin_regex", mode="before")
    @classmethod
    def _regex_vacia_es_none(cls, valor: object) -> object:
        if isinstance(valor, str) and not valor.strip():
            return None
        return valor

    @field_validator("llm_temperature", "llm_thinking_level", mode="before")
    @classmethod
    def _vacio_es_none(cls, valor: object) -> object:
        """``LLM_TEMPERATURE=`` (vacío) en el ``.env`` significa «usar el valor del modelo»."""
        if isinstance(valor, str):
            valor = valor.strip().lower()
            return None if valor in ("", "none", "null") else valor
        return valor

    @field_validator("log_level", mode="before")
    @classmethod
    def _nivel_en_mayusculas(cls, valor: object) -> object:
        return valor.upper() if isinstance(valor, str) else valor

    @model_validator(mode="after")
    def _validar_fragmentacion(self) -> "Settings":
        if self.chunk_overlap >= self.chunk_size:
            raise ValueError("CHUNK_OVERLAP debe ser menor que CHUNK_SIZE")
        return self

    def exigir_clave_google(self) -> str:
        """Devuelve la clave de Gemini o explica cómo configurarla."""
        if self.google_api_key is None or not self.google_api_key.get_secret_value().strip():
            raise RuntimeError(
                "Falta GOOGLE_API_KEY. Cópiala en el archivo .env (ver .env.example)."
            )
        return self.google_api_key.get_secret_value()


@lru_cache
def obtener_configuracion() -> Settings:
    """Devuelve una única instancia de ``Settings`` (se lee el ``.env`` una sola vez)."""
    return Settings()
