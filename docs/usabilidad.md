# Evaluación de usabilidad con estudiantes (HU16)

Material para la sesión con estudiantes en proceso de grado: una guía de tareas, el cuestionario SUS y el
cálculo de resultados. Criterios de HU16: participan al menos cinco estudiantes, se aplica el SUS y se
reporta el puntaje promedio, y se reporta la tasa de éxito de las tareas asignadas.

Los datos los pone el asesor. En el repositorio no hay resultados de ejemplo.

## Antes de la sesión

- Cada participante usa la aplicación publicada (https://chatbot-trabajos-grado-frontend.vercel.app) desde su
  celular o computador. Abre la página un minuto antes: el servicio gratuito se duerme y la primera consulta
  puede tardar hasta un minuto y medio.
- Se identifica a cada persona solo con un código (`P01`, `P02`, …). No se anotan nombres ni correos.
- Se pide consentimiento verbal: se explica que se mide la herramienta y no a la persona, que es voluntario y
  que los datos se reportan de forma anónima.
- Quien observa no ayuda ni da pistas durante las tareas. Si el participante se bloquea más de dos minutos, se
  marca la tarea como no lograda y se pasa a la siguiente.

## Tareas

Se leen una por una, sin decir dónde está cada función. Una tarea cuenta como lograda (`1`) si la persona
cumple el criterio sin ayuda.

| Tarea | Qué se le pide | Se considera lograda si… |
|---|---|---|
| T1 | «Averigua cuál es la extensión máxima del resumen del trabajo de grado.» | Formula la pregunta, obtiene la respuesta y dice que son 300 palabras. |
| T2 | «Averigua qué secciones debe tener el documento final del trabajo de grado.» | Obtiene la respuesta y nombra al menos tres de las secciones que aparecen en ella. |
| T3 | «Dime de qué documento y de qué página sale la respuesta que acabas de obtener.» | Señala las fuentes que se muestran bajo la respuesta (documento y página). |
| T4 | «Pregunta cuál es la fecha de entrega del trabajo de grado en este periodo.» | Obtiene la respuesta y explica con sus palabras que el asistente no tiene esa información en los documentos. |
| T5 | «Dinos si la respuesta te fue útil o no.» | Encuentra y pulsa Útil o No útil en una respuesta. |
| T6 | «Empieza una conversación nueva desde cero.» | Pulsa «Nueva conversación» y la pantalla vuelve al inicio. |

Si durante la sesión cambia la interfaz, se ajusta esta tabla antes de aplicar la prueba, para que las tareas
sigan siendo posibles.

Opcional: anotar el tiempo (en segundos) que tardó en cada tarea.

## Cuestionario SUS

Al terminar las tareas cada persona responde las diez frases con una escala de 1 («Totalmente en desacuerdo»)
a 5 («Totalmente de acuerdo»). Se aplica completo y en este orden.

| N.º | Frase |
|---|---|
| 1 | Creo que me gustaría utilizar este sistema con frecuencia. |
| 2 | Encontré el sistema innecesariamente complejo. |
| 3 | Pensé que el sistema era fácil de usar. |
| 4 | Creo que necesitaría el apoyo de un técnico para poder utilizar este sistema. |
| 5 | Encontré que las diversas funciones de este sistema estaban bien integradas. |
| 6 | Pensé que había demasiada inconsistencia en este sistema. |
| 7 | Imagino que la mayoría de las personas aprenderían a utilizar este sistema muy rápidamente. |
| 8 | Encontré el sistema muy complicado de usar. |
| 9 | Me sentí muy seguro al utilizar el sistema. |
| 10 | Necesité aprender muchas cosas antes de poder continuar con el sistema. |

Una pregunta abierta opcional para el informe: «¿Qué fue lo que más te costó o más te gustó?».

## Registrar los datos

Se copian las plantillas de `eval/usabilidad/` (con un nombre propio, por ejemplo `sus_2026-12.csv`) y se
llenan una fila por participante o por tarea. Excel sirve: se guarda como «CSV» y el separador puede ser coma
o punto y coma.

`sus.csv`: el código y las diez respuestas tal como las marcó la persona (1 a 5), sin invertir nada.

```csv
participante,p1,p2,p3,p4,p5,p6,p7,p8,p9,p10
P01,4,2,5,1,4,2,5,1,4,2
```

`tareas.csv`: una fila por participante y tarea; `exito` es `1`/`0` (o `si`/`no`) y `tiempo_s` es opcional.

```csv
participante,tarea,exito,tiempo_s
P01,T1,1,35
P01,T2,0,
```

## Calcular los resultados

```powershell
python -m app.cli usabilidad --sus eval/usabilidad/sus_2026-12.csv --tareas eval/usabilidad/tareas_2026-12.csv
```

Genera `eval/reports/usabilidad_<fecha>.md` y `.json` con el puntaje SUS de cada participante y su promedio, y
la tasa de éxito global y por tarea. Si hay menos de cinco participantes, o si alguien aparece en un solo
archivo, el reporte lo advierte y el comando termina con código 1. Si un valor está fuera de rango, se repite
o falta, explica en qué fila.

## Aplicación realizada (diciembre de 2026)

La prueba se aplicó de forma remota y no moderada con un formulario de Google, enviado por mensaje a dos
estudiantes que participaron de forma voluntaria y anónima (`P01` y `P02`). El formulario incluyó cuatro de las
seis tareas (T1, T3, T4 y T5), con la respuesta del asistente copiada por cada participante como evidencia, y
el SUS completo. No se aplicaron T2 ni T6 y no se midieron tiempos.

Datos: [`sus_2026-12.csv`](../eval/usabilidad/sus_2026-12.csv) y
[`tareas_2026-12.csv`](../eval/usabilidad/tareas_2026-12.csv). Reporte:
[`usabilidad_20261213T133832.md`](../eval/reports/usabilidad_20261213T133832.md): SUS promedio 71,2 (P01 60,0;
P02 82,5) y 100 % de éxito en las tareas (8 de 8). Con dos participantes no se cumple el mínimo de cinco del
criterio y el resultado es solo orientativo. Las respuestas de P01 a las frases 3, 5 y 10 no concuerdan con su
comentario ni con el resto de su cuestionario, lo que sugiere una confusión con la escala; se reportan tal como
se registraron.

## Cómo se calcula el SUS

Cada persona tiene una puntuación de 0 a 100:

1. En las frases impares (1, 3, 5, 7, 9; redactadas en positivo) se resta 1 a la respuesta.
2. En las pares (2, 4, 6, 8, 10; redactadas en negativo) se resta la respuesta a 5.
3. Se suman los diez valores (de 0 a 40) y el resultado se multiplica por 2,5.

El puntaje del sistema es el promedio de los participantes. Como referencia: 68 es el promedio de muchos
estudios y 70 o más se considera usabilidad aceptable. Con cinco personas el promedio es orientativo: sirve
para detectar problemas, no para generalizar.

## Referencias

- Brooke, J. (1996). SUS: a «quick and dirty» usability scale. En *Usability Evaluation in Industry*.
- Bangor, A., Kortum, P. y Miller, J. (2008). An empirical evaluation of the System Usability Scale.
  *International Journal of Human-Computer Interaction*, 24(6).
- Sauro, J. y Lewis, J. R. (2016). *Quantifying the User Experience* (2.ª ed.).
