# Clasificación de la comparación chatbot frente a Gemini sin RAG (HU15)

Reporte clasificado: [`linea_base_20261212T230724`](linea_base_20261212T230724.md). Los valores están en el campo `clasificacion` del `.json` y los porcentajes en [`linea_base_20261212T230724_resumen.md`](linea_base_20261212T230724_resumen.md).

## Criterios

Cada respuesta se clasificó con estos criterios y se dejó el motivo de cada decisión en la tabla de detalle.

- **Correcta:** la respuesta contiene todos los elementos de la respuesta esperada del banco (se aceptan sinónimos) y no contradice los documentos oficiales. La información adicional no penaliza.
- **Sustentada en el corpus:** todo lo que afirma la respuesta está respaldado por los dos documentos oficiales. Las respuestas del chatbot se contrastaron con el texto de las páginas citadas. Las de Gemini sin recuperación no se basan en esos documentos: describen normas generales (APA, estructuras «estándar») o condicionan la respuesta a la institución, por lo que ninguna se considera sustentada.
- **Sin información (D14):** el chatbot no afirmó nada fuera del corpus, por lo que cuenta como sustentada, pero no como correcta, porque el corpus sí contiene la respuesta.

## Detalle por pregunta

| Pregunta | Chatbot correcta | Motivo | Gemini correcta | Motivo |
|---|---|---|---|---|
| D01 | Sí | Lista las siete secciones del formato (desarrollo e implementación equivale a estrategia metodológica y desarrollo). | Sí | Incluye las siete secciones dentro de una estructura genérica con secciones adicionales (portada, dedicatoria, glosario). |
| D02 | Sí | 300 palabras. | No | No da el dato: pide el contexto y ofrece rangos genéricos (150 a 500 palabras). |
| D03 | Sí | Propósito, método, resultados y conclusiones, e invitar al lector a seguir leyendo. | No | Cubre propósito, método y resultados, pero no menciona que debe invitar a seguir leyendo y agrega requisitos ajenos al formato (palabras clave obligatorias). |
| D04 | Sí | Motivación, antecedentes, justificación, sistematización, planteamiento, indicadores, alcance y objetivos. | No | Estructura genérica de introducción (gancho, contexto, objetivos); no menciona sistematización, indicadores ni alcance. |
| D05 | Sí | Orientación, pertinencia, factibilidad y evidenciable. | No | Criterios genéricos (claridad, relevancia, viabilidad); no menciona orientación ni que sea evidenciable. |
| D06 | Sí | Contenidos teóricos aplicados al problema, sin definiciones de libro de texto; antecedentes como otras soluciones que generan requerimientos. | No | Pide definir formalmente los conceptos (lo contrario del formato) y trata los antecedentes como estudios previos, no como soluciones que generan requerimientos. |
| D07 | Sí | Sí, por uno alusivo a la temática, sin alterar los requerimientos de contenido. | Sí | Sí, por uno que refleje el contenido de la sección; agrega que se revisen las normas de la institución. |
| D08 | Sí | Fases y su cobertura, herramientas, normas o procesos estándar y particularidades de la implementación. | No | Metodología de investigación genérica (enfoque, población y muestra, instrumentos); no menciona cobertura de fases, normas ni particularidades de la implementación. |
| D09 | Sí | Productos y entregables en el orden de los objetivos específicos. | No | Habla de datos y estadísticas; no menciona productos ni entregables. |
| D10 | Sí | Contraste con requerimientos, cumplimiento de objetivos, limitaciones, reflexiones sobre el aprendizaje y trabajo futuro. | No | Cubre cumplimiento de objetivos, limitaciones y recomendaciones, pero no el contraste con los requerimientos ni las reflexiones sobre el aprendizaje. |
| D11 | Sí | Numeradas consecutivamente, explicadas y referenciadas en el texto, con su fuente al final. | Sí | Numeración, mención en el texto y fuente en la nota inferior, según APA. |
| D12 | Sí | No; referenciar la literatura y explicar cómo se aplica al problema. | No | Responde que depende y que, ante evaluadores académicos, sí hay que explicar los fundamentos (contradice el formato). |
| D13 | Sí | Todos los textos citados y ninguno más; sugiere gestores de referencias. | No | Da la regla de citados y no citados, pero no menciona los gestores sugeridos. |
| D14 | No | Responde que no encontró la información, aunque el corpus indica la norma IEEE (falla de generación: el fragmento con la norma superó el umbral y llegó al modelo). | No | Responde que depende del área y la institución; no indica IEEE como la norma exigida. |
| D15 | No | Detalla la introducción y la metodología, pero omite el cronograma de actividades y las referencias. | Sí | Incluye introducción con sus partes, marco teórico, metodología, cronograma y referencias, dentro de una estructura genérica con secciones adicionales. |
| D16 | Sí | Objetivo general, objetivos específicos, impacto, alcance y restricciones. | No | No menciona alcance ni restricciones como componentes de la formulación. |
| D17 | Sí | Cifras e indicadores de la evolución del problema que permitan definir metas. | No | Pide datos sobre la magnitud del problema, pero no indicadores de su evolución para fijar metas. |
| D18 | Sí | Un solo enunciado claro y medible. | No | Claro, conciso y con verbos medibles, pero no indica que sea un solo enunciado. |
| D19 | Sí | Cronograma o diagrama de Gantt, como imagen o tabla. | Sí | Diagrama de Gantt, gráfico o en tabla. |
| D20 | Sí | Importancia de resolver el problema y pertinencia en el programa académico. | No | Relevancia y beneficiarios; no menciona la pertinencia en el programa académico. |
| D21 | No | Fases y su cobertura, pero omite herramientas, normas o procesos estándar y particularidades de la implementación. | No | Metodología de investigación genérica; no menciona cobertura de fases, herramientas ni normas. |
| D22 | Sí | Temas a profundizar sin definiciones de libro de texto; antecedentes de proyectos similares que dan requerimientos preliminares. | No | Pide definir formalmente los conceptos (lo contrario del formato) y trata los antecedentes como estudios previos. |
| D23 | Sí | Editor de Word o LaTeX, Mendeley, Zotero o BibTeX. | Sí | Zotero, Mendeley, JabRef/BibTeX con LaTeX y las herramientas nativas de Word. |
