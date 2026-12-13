"""Dobles de prueba sin red: modelo de embeddings determinista y LLM simulado."""

import hashlib
import json
import math
import re

import httpx
from llama_index.core.base.embeddings.base import BaseEmbedding
from llama_index.core.base.llms.types import (
    ChatMessage,
    ChatResponse,
    CompletionResponse,
    LLMMetadata,
    MessageRole,
)
from llama_index.core.llms import CustomLLM
from pydantic import PrivateAttr

_PALABRA = re.compile(r"\w+", re.UNICODE)


class EmbeddingFalso(BaseEmbedding):
    """Bolsa de palabras con hashing: textos con palabras en común quedan cerca.

    Cuenta las llamadas para verificar que una ingesta sin cambios no usa la API.
    """

    dim: int = 64
    _llamadas: int = PrivateAttr(default=0)

    @property
    def llamadas(self) -> int:
        return self._llamadas

    def _vector(self, texto: str) -> list[float]:
        self._llamadas += 1
        v = [0.0] * self.dim
        for palabra in _PALABRA.findall(texto.lower()):
            indice = int(hashlib.md5(palabra.encode()).hexdigest(), 16) % self.dim
            v[indice] += 1.0
        norma = math.sqrt(sum(x * x for x in v)) or 1.0
        return [x / norma for x in v]

    def _get_query_embedding(self, query: str) -> list[float]:
        return self._vector(query)

    def _get_text_embedding(self, text: str) -> list[float]:
        return self._vector(text)

    async def _aget_query_embedding(self, query: str) -> list[float]:
        return self._vector(query)


class LLMFalso(CustomLLM):
    """LLM simulado: devuelve una respuesta fija (o lanza un error) y guarda los mensajes."""

    respuesta: str = "Respuesta simulada (Formato de proyecto de grado, p. 1)."
    error: str | None = None
    _mensajes: list = PrivateAttr(default_factory=list)

    @property
    def mensajes(self) -> list:
        return self._mensajes

    @property
    def llamadas(self) -> int:
        return len(self._mensajes)

    @property
    def metadata(self) -> LLMMetadata:
        return LLMMetadata(model_name="llm-falso", is_chat_model=True)

    def chat(self, messages, **kwargs) -> ChatResponse:
        self._mensajes.append(list(messages))
        if self.error:
            raise TimeoutError(self.error)
        return ChatResponse(message=ChatMessage(role=MessageRole.ASSISTANT, content=self.respuesta))

    def complete(self, prompt: str, formatted: bool = False, **kwargs) -> CompletionResponse:
        return CompletionResponse(text=self.respuesta)

    def stream_complete(self, prompt: str, formatted: bool = False, **kwargs):
        yield CompletionResponse(text=self.respuesta, delta=self.respuesta)


class TursoFalso:
    """Servidor de Turso en memoria, sin red: entiende solo las sentencias de las calificaciones.

    Se conecta al cliente real con ``transporte``, así las pruebas cubren la codificación de los
    argumentos y la lectura de las respuestas. ``peticiones`` guarda lo que recibió, para revisar
    qué se envía y que los valores nunca viajan dentro del texto SQL.
    """

    def __init__(self) -> None:
        self.filas: list[dict[str, object]] = []
        self.peticiones: list[httpx.Request] = []
        self.estado = 200
        self.rechazar_sql = False
        self._siguiente_id = 1
        self.transporte = httpx.MockTransport(self._atender)

    def _atender(self, peticion: httpx.Request) -> httpx.Response:
        self.peticiones.append(peticion)
        if self.estado != 200:
            return httpx.Response(self.estado, text="detalle interno: /srv/secreto")
        resultados = []
        for pedido in json.loads(peticion.content)["requests"]:
            if pedido["type"] != "execute":
                resultados.append({"type": "ok", "response": {"type": pedido["type"]}})
            elif self.rechazar_sql:
                resultados.append({"type": "error", "error": {"message": "SQL: /srv/secreto"}})
            else:
                sql = pedido["stmt"]["sql"]
                args = [a.get("value") for a in pedido["stmt"]["args"]]
                filas = self._ejecutar(" ".join(sql.split()), args)
                resultados.append(
                    {"type": "ok", "response": {"type": "execute", "result": {"rows": filas}}}
                )
        return httpx.Response(200, json={"results": resultados})

    @staticmethod
    def _entero(valor: object) -> dict[str, str]:
        return {"type": "integer", "value": str(valor)}

    @staticmethod
    def _texto(valor: object) -> dict[str, str]:
        return {"type": "text", "value": str(valor)}

    def _ejecutar(self, sql: str, args: list[object]) -> list[list[dict[str, str]]]:
        if sql.startswith("CREATE TABLE IF NOT EXISTS calificaciones"):
            return []
        if sql.startswith("INSERT INTO calificaciones"):
            creada_en, pregunta, respuesta, fuentes, tipo, util = args
            self.filas.append(
                {
                    "id": self._siguiente_id,
                    "creada_en": creada_en,
                    "pregunta": pregunta,
                    "respuesta": respuesta,
                    "fuentes": fuentes,
                    "tipo": tipo,
                    "util": int(str(util)),
                }
            )
            self._siguiente_id += 1
            return []
        if sql.startswith("DELETE FROM calificaciones"):
            corte = self._siguiente_id - 1 - int(str(args[0]))
            self.filas = [f for f in self.filas if int(str(f["id"])) > corte]
            return []
        if sql.startswith("SELECT COUNT(*)"):
            utiles = sum(int(str(f["util"])) for f in self.filas)
            return [[self._entero(len(self.filas)), self._entero(utiles)]]
        if sql.startswith("SELECT id, creada_en"):
            limite, desplazamiento = int(str(args[0])), int(str(args[1]))
            recientes = sorted(self.filas, key=lambda f: -int(str(f["id"])))
            return [
                [
                    self._entero(f["id"]),
                    self._texto(f["creada_en"]),
                    self._texto(f["pregunta"]),
                    self._texto(f["respuesta"]),
                    self._texto(f["fuentes"]),
                    self._texto(f["tipo"]),
                    self._entero(f["util"]),
                ]
                for f in recientes[desplazamiento : desplazamiento + limite]
            ]
        raise AssertionError(f"Sentencia no prevista en la prueba: {sql}")
