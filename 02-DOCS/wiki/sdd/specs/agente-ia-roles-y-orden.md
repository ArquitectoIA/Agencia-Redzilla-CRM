---
type: spec
author: RedzyMaster
branch: feat/agente-ia-roles-y-orden
status: approved in autopilot (2026-12-12; la persona propuso el problema y respondió «empieza sigue no me preguntes tanto» a «¿empiezo por la entrega 1?»). Aprobada en bloque, no punto por punto.
timestamp: 2026-12-12T00:00:00Z
---
# Agente IA ordenado: dos roles claros (atiende al cliente / trabaja por dentro) y proveedores por rol

## Problem & why
La sección «Agente de IA» mezcla todo en una pantalla larga de dos columnas: encendido, entrenamiento, instrucciones, precalificación, proveedores, probar, gasto y consumo. La persona responsable la ve desordenada y poco profesional. Además no está claro qué IA habla con el cliente (el chatbot) y qué IA trabaja por dentro (resume, etiqueta, califica, y es la que aprende de todas las conversaciones para darle información al chatbot). Por último, la lista de modelos gratuitos de OpenRouter que dejé fija está desactualizada: el modelo por defecto ya no existe y Nemotron (4 modelos gratuitos hoy) no aparece.

## Cost of not building it
Cada cuenta nueva ve una pantalla confusa donde no sabe qué toca; el aprendizaje que viene después (entrega 2) no tiene dónde vivir con claridad; y el paso de OpenRouter de la cadena gratuita fallaría porque su modelo ya no existe.

## The cheapest alternative
Dejar la pantalla como está y solo cambiar el nombre del modelo de OpenRouter. Arregla el fallo del modelo pero no el desorden ni la confusión entre chatbot y operativa, que es lo que más molesta.

## Goals
- La sección se organiza en pestañas, cada una con una sola cosa: **Resumen**, **Atención al cliente**, **Trabajo interno y aprendizaje**, **Proveedores**, **Consumo y límites**.
- Dos roles con nombre claro y una explicación de una línea cada uno: **Atención al cliente** (la IA que habla con el cliente: responde o sugiere) y **Trabajo interno** (la que nunca habla con el cliente: resume, etiqueta, califica y aprende de todas las conversaciones).
- Cada rol tiene su **propia cadena de proveedores**; si el rol interno no tiene la suya, usa la de atención al cliente.
- Los modelos gratuitos de OpenRouter se muestran desde la **lista viva** de OpenRouter (incluye Nemotron), con una lista de respaldo si no se puede consultar; el modelo por defecto de OpenRouter es uno que existe hoy.

## Non-goals / out of scope
- Que la IA aprenda de verdad, la memoria de la cuenta, lecciones aprobables con un clic, la mejora medible y el botón «Corregir»: es la entrega 2 (otra spec).
- Cambiar cómo responde la IA, sus instrucciones o la precalificación (solo se reubican en la pantalla).
- Cobro, y reordenar la cadena según calidad.
- Cambiar el modo entrenamiento o su cálculo de acierto (se muestra en la pestaña de aprendizaje, igual que hoy).

## Users & context
Dueño y administrador de una cuenta que configuran la IA; gerente que ve la configuración sin editar proveedores; asesor y observador, que ven solo el entrenamiento como hoy.

## What the user can do
- Un dueño o administrador puede moverse entre cinco pestañas y editar cada cosa en su pestaña; el gerente las ve sin poder editar donde hoy no puede; asesor y observador ven solo el entrenamiento.
- Un dueño o administrador puede ordenar, cambiar y probar la cadena de proveedores **de cada rol** por separado, o dejar que el rol interno use la de atención al cliente.

## What result they get
Una pantalla por pestañas, con una sola tarjeta principal por tema y textos en lenguaje simple. En Proveedores se ven dos secciones, «Atención al cliente» y «Trabajo interno», cada una con su cadena. Referencia aprobada: la propuesta de la persona en el chat («pestañas ordenadas, claro qué es operativa y qué es chatbot»); no hay maqueta previa, así que se registra como `review-after` (ver Points to clarify).

## What it must respect
- La cadena de proveedores y sus reglas ya fusionadas (PR 251): solo gratuito sin llave propia, llaves cifradas nunca completas, tope diario y por minuto, pausa de pasos, aislamiento entre cuentas.
- Roles: llaves y proveedores solo dueño y administrador; asesor solo entrenamiento; lo que hoy ve el gerente se sigue viendo.
- Nada de lo que hoy funciona deja de funcionar: responder, sugerir, resumir, etiquetar y calificar siguen usando la cadena de la cuenta (migración aditiva que conserva todos los pasos actuales como «atención al cliente»).
- Todo es por cuenta (se venden cuentas).

## How it proves it
Pruebas automáticas: unitarias del motor (qué cadena usa cada tarea y la regla «interno sin cadena propia usa la de atención»), e2e con base real de las rutas por rol (403, aislamiento, reemplazo por rol) y de la migración, y Playwright en 5 tamaños para las pestañas y proveedores por rol. Queda como evidencia la salida de la batería y las capturas de Playwright.

## Behaviour
- Cada tarea de IA pertenece a un rol: responder y sugerir → atención al cliente; resumir, etiquetar, calificar y laboratorio → trabajo interno.
- El motor elige la cadena del rol; si el rol interno no tiene pasos propios, usa los de atención al cliente; si tampoco hay, la cadena gratuita por defecto.
- La migración deja todos los pasos existentes como «atención al cliente».
- La lista de modelos gratuitos de OpenRouter se consulta a su lista pública y se recuerda una hora; si falla, se usa una lista de respaldo con modelos que existen hoy. Un modelo de OpenRouter que termina en «:free» sigue aceptándose sin llave propia.
- Pestañas: el contenido de cada una conserva sus campos actuales; guardar sigue funcionando igual.

## Acceptance criteria
1. Given una cuenta con pasos de cadena guardados, When se migra, Then todos quedan como rol atención al cliente, con las mismas posiciones y llaves.
2. Given una tarea de responder o sugerir, When el motor elige cadena, Then usa los pasos de atención al cliente.
3. Given una tarea de resumir, etiquetar o calificar y la cuenta con pasos propios de trabajo interno, When el motor elige cadena, Then usa esos pasos.
4. Given una tarea interna y la cuenta sin pasos de trabajo interno, When el motor elige cadena, Then usa la de atención al cliente.
5. Given un dueño, When guarda la cadena de un rol, Then la del otro rol no cambia; con rol inexistente responde 400.
6. Given gerente, asesor u observador, When llama a las rutas de proveedores por rol, Then recibe 403.
7. Given una cuenta A y otra B, When A guarda su cadena de un rol, Then B no la ve ni se afecta.
8. Given OpenRouter alcanzable, When el dueño abre Proveedores, Then los modelos sugeridos de OpenRouter incluyen los gratuitos vivos (con Nemotron si existe); Given no alcanzable, Then se muestra la lista de respaldo.
9. Given el dueño, When abre «Agente de IA», Then ve las cinco pestañas con su contenido; Given un asesor, Then ve solo el entrenamiento.
10. Given el dueño en Proveedores, Then ve las dos secciones con una explicación de una línea del rol, y puede marcar que el trabajo interno use la cadena de atención al cliente.

## Points to clarify
- **suposición tomada** — el rol de cada tarea es el listado en Behaviour. *Base:* responder y sugerir son las únicas tareas que producen texto para el cliente o el asesor frente al cliente. *Riesgo:* si «sugerir» debiera ser interno, cambia el criterio 2.
- **suposición tomada** — «Trabajo interno» incluye el laboratorio de pruebas. *Base:* no habla con clientes reales. *Riesgo:* bajo.
- **suposición tomada** — las pestañas y su contenido son las de Goals, sin maqueta previa. *Base:* la propuesta de la persona en el chat. *Riesgo:* ajustes visuales al probar; se registra como revisión posterior (`review-after`).
- **decisión diferida** — memoria de la cuenta, lecciones, mejora medible y botón «Corregir»: entrega 2.
- **decisión diferida** — elegir modelo por calidad automáticamente.
- **área no formulable** — cómo se verá la memoria compartida entre los dos roles dentro de la pestaña de aprendizaje; se afina en la entrega 2.
