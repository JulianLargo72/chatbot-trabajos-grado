# Convenciones del código

Reglas cortas que se aplican en todo el repositorio. Las comprueban `ruff`, `mypy`, `eslint`,
`prettier` y las pruebas; las que no puede comprobar una herramienta se revisan en cada PR.

## Idioma

Identificadores, comentarios, docstrings, mensajes de commit y textos de la interfaz van en
español. El inglés queda solo para lo que impone el lenguaje, el framework o el ecosistema:

- carpetas de FastAPI: `api/`, `core/`, `services/`, `schemas/`;
- archivos y funciones que Next.js y FastAPI exigen por nombre: `page.tsx`, `layout.tsx`, `lifespan`;
- hooks de React (`use*`) y nombres de librerías.

## Nombres

| Dónde | Funciones y variables | Clases, componentes y tipos | Archivos |
|---|---|---|---|
| Python | `snake_case` | `PascalCase` | `snake_case.py` |
| TypeScript | `camelCase` | `PascalCase` | componentes en `PascalCase.tsx`; los de `lib/` en minúscula |

Las funciones que construyen algo llevan `crear_` (`crear_app`, `crear_llm`, `crear_divisor`) y las
que leen configuración, `obtener_`.

## Comentarios

Un comentario explica un porqué que el código no dice: una restricción, un error de un navegador,
una decisión de accesibilidad o de seguridad. No cuenta qué hace la línea siguiente. Dentro del JSX
solo se comenta si es indispensable.

## Docstrings

- **Python:** una línea que diga qué hace la función y por qué existe.
- **TypeScript:** JSDoc solo en lo que `lib/` exporta.

## Estilo y comprobaciones

- **Backend:** `ruff check .`, `ruff format .` y `mypy` (modo básico sobre `app/`). Complejidad
  máxima de 12 por función.
- **Frontend:** `npm run format:check` (Prettier, 110 columnas), `npm run lint` (incluye reglas de
  accesibilidad `jsx-a11y`) y `npm run typecheck`.
- **Datos que llegan de fuera** (la respuesta del servidor, el historial guardado) se validan con
  una función `es…` que devuelve un tipo (`esRespuestaChat`) en lugar de usar un `as`.
- **Estilos:** CSS Modules por componente. Los colores salen de las variables de `app/globals.css`;
  el texto solo para lectores de pantalla usa la clase global `.solo-lectores`.
