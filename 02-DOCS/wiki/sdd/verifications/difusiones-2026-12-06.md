---
type: verification
title: Verification — difusiones — 2026-12-06 (borrador, falta la prueba real con Meta)
description: Matriz de verificación de «difusiones v2», criterio por criterio (M1 a M38), con la prueba que demuestra cada uno. Borrador de la tarea T19.
tags: [sdd, verification, whatsapp, difusiones, meta]
timestamp: 2026-12-06T12:00:00Z
topic: sdd
slug: difusiones
source_state: bcf0b38 (rama feat/difusiones-v2-cierre; controles corridos sobre a3fa7dc)
---

# Verificación — difusiones v2 — matriz de criterios

**Estado: BORRADOR.** Falta la prueba real con Meta (tabla al final) y quedan criterios parciales. Con esto T19 todavía no se puede dar por cerrada.

Criterios: [spec](../specs/difusiones.md), M1 a M38. Plan: [plan](../plans/difusiones.md), §5 y tarea T19. Avance: [progress](../progress/difusiones.md).

## Cómo se hizo esta matriz

- Se leyó el código de las pruebas, no solo la etiqueta del nombre. Para esta matriz **no se ejecutó ninguna prueba**: los resultados son los de la sección «Controles».
- Cada evidencia va como `archivo › nombre de la prueba`. Los nombres están copiados tal cual del código.
- Rutas cortas: `test/…` y `src/…` son de `backend/`; `e2e/…` es de `frontend/`.

**Qué significa cada estado**

- **probado** — la prueba ejercita el comportamiento real contra la base de datos, el servidor o la pantalla.
- **probado con doble** — depende de algo fingido; la nota dice qué.
- **parcial** — una parte del criterio tiene prueba y otra no; la nota dice cuál falta.
- **NO PROBADO** — no hay prueba que lo demuestre.

**Los dobles que se repiten**

- *Meta fingido*: en todas las pruebas del servidor el canal es simulado (`settings: { simulated: true }`) y se espía `ChannelsService.send`. Ningún mensaje sale hacia Meta.
- *Reloj a mano*: las pruebas del reloj llaman a la vuelta del reloj pasándole la hora (`tick(hora)`). El disparo automático de cada minuto no se prueba.
- *Base fingida*: algunas pruebas de unidad usan un doble de la base en memoria.
- *Pantalla con API fingida*: en Playwright, «Enviar ahora», los estados Enviando y Terminada, los números, la plantilla con imagen y los mensajes del chat se fingen en el navegador.

## Resumen

| Estado | Cuántos | Criterios |
|---|---|---|
| probado | 16 | M1, M2, M3, M4, M5, M6, M11, M12, M13, M14, M15, M17, M18, M20, M21, M24 |
| probado con doble | 20 | M7, M8, M9, M10, M16, M19, M22, M23, M26, M27, M28, M29, M30, M31, M32, M33, M34, M35, M36, M37 |
| parcial | 2 | M25, M38 |
| NO PROBADO | 0 | — |

Ojo: «probado con doble» incluye **todo lo que es enviar**. Ningún envío ha salido todavía por Meta de verdad.

## Etiquetas corridas en los nombres de las pruebas (corregidas)

En `test/broadcasts-clock.e2e-spec.ts` varias etiquetas no coincidían con la spec. Las pruebas estaban bien; el número del nombre era el que estaba mal. Ya se corrigieron los títulos (entrega 6), sin tocar lo que afirman las pruebas:

- Las que decían «M29» (plantilla no aprobada, canal desconectado) demuestran **M26**: ahora dicen «M26».
- Las que decían «M23» sobre filas colgadas demuestran **M29** (reinicio): ahora dicen «M29».
- La que decía «M23, M26» demuestra M23; de M26 no afirma nada: ahora dice solo «M23».

## Permiso y aislamiento

| Criterio | Estado | Evidencia | Nota |
|---|---|---|---|
| **M1** — Sin permiso no se ve «Difusiones» y el servidor rechaza toda petición | probado | `test/broadcasts-create.e2e-spec.ts › sin permiso de difusiones (y el observador) todo responde 403, y sin sesión 401` · `test/broadcasts-access.e2e-spec.ts › D1: un asesor y un gerente sin permiso no pueden usar difusiones` · `test/broadcasts-import.e2e-spec.ts › sin permiso de difusiones (asesor sin permiso, observador) responde 403 antes de leer nada` · `e2e/difusiones-lista.spec.ts › M1: sin permiso no aparece la sección y la dirección directa no muestra la lista` · `e2e/difusiones-lista.spec.ts › M1: el observador no ve la sección y, por la dirección, no ve la lista ni la pide` | Servidor y pantalla reales. La etiqueta «D1» es de la versión 1; la prueba sigue valiendo. |
| **M2** — El propietario da el permiso y el asesor ve la sección | probado | `test/broadcasts-access.e2e-spec.ts › D2: el propietario da el permiso en Equipo, la persona puede usar difusiones y queda auditado` · `e2e/difusiones-lista.spec.ts › M2: el propietario activa el interruptor y la sección aparece para ese asesor; queda como estaba` | Interruptor real en Equipo, contra el servidor real. |
| **M3** — Otra empresa no encuentra la difusión (ver, enviar, informe) | probado | `test/broadcasts-create.e2e-spec.ts › M3: otra cuenta no la encuentra, ni con su propia sesión ni usando la cuenta ajena` · `test/broadcasts-create.e2e-spec.ts › M3 / R3: un canal, archivo, etiqueta, etapa, responsable, canal de filtro o carga de otra cuenta responde «no existe», uno por uno` · `test/broadcasts-lifecycle.e2e-spec.ts › otra cuenta no alcanza ninguna ruta y sin permiso responde 403` · `test/broadcasts-access.e2e-spec.ts › aislamiento: la lista solo trae difusiones de la cuenta activa` · `test/broadcasts-counters.e2e-spec.ts › con dos cuentas, un estado o una respuesta de la cuenta A no cambia filas ni contadores de la cuenta B` | El informe es el resumen que viene en ver y en la lista; no hay ruta aparte. |
| **M4** — El asesor solo alcanza los contactos que puede ver | probado | `test/broadcasts-audience.e2e-spec.ts › M4 / R2: un asesor solo ve los suyos, venga el contacto del filtro que venga` · `test/broadcasts-audience.e2e-spec.ts › un asesor con audiencia SOLO por canal y fecha, o SOLO por etapa, no alcanza contactos ajenos ni en los conteos` · `test/broadcasts-lifecycle.e2e-spec.ts › R1, R39: un asesor no cancela la difusión de otro; un gerente sí; un asesor solo alcanza a sus contactos` | Base real. |

## Plantilla y datos

| Criterio | Estado | Evidencia | Nota |
|---|---|---|---|
| **M5** — Solo se ofrecen plantillas aprobadas que Redzy sabe enviar | probado | `test/broadcasts-create.e2e-spec.ts › M5: una plantilla sin aprobar o que no se puede enviar es TEMPLATE (vista previa) y se rechaza al crear; una inexistente no existe` · `test/broadcasts-create.e2e-spec.ts › M5: crea una difusión con una plantilla aprobada y enviable, y queda auditada sin datos personales` · `e2e/difusiones-enviar.spec.ts › M5: solo se ofrecen las plantillas aprobadas que Redzy sabe enviar, del número elegido` | En la pantalla, las plantillas no aprobadas se añaden fingidas a la lista real para comprobar que no se ofrecen. |
| **M6** — Un hueco sin origen no deja pasar al paso siguiente | probado | `` test/broadcasts-create.e2e-spec.ts › M6: un hueco sin origen y una plantilla sin su archivo salen en `missing`; con todo, la difusión no guarda nada de Meta (R34) `` · `` test/broadcasts-lifecycle.e2e-spec.ts › R8: con `missing` no vacío no se crea nada, ni enviando ni programada `` · `e2e/difusiones-enviar.spec.ts › M6 y M11: un hueco sin origen o con reserva vacía no deja avanzar; «columna del archivo» no se ofrece; la vista previa cambia con los datos` | La prueba del servidor incluye una plantilla con dos huecos y uno sin cubrir. |
| **M7** — Origen «nombre» con reserva «cliente»: Ana recibe «Ana», sin nombre recibe «cliente» | probado con doble | `src/modules/broadcasts/variables.spec.ts › «Ana» recibe «Ana»` · `src/modules/broadcasts/variables.spec.ts › sin nombre recibe «cliente»; vacío o solo espacios también` · `src/modules/broadcasts/variables.spec.ts › resuelve por persona: «Ana» recibe «Ana», sin nombre recibe «cliente», quien no existe también` · `test/broadcasts-lifecycle.e2e-spec.ts › M19, M21, R37, R42: de 100 candidatos (5 sin identificador, 3 de baja, 2 bloqueados, 1 fusionado) nace SENDING con 90 filas PENDING y los excluidos guardados` · `src/modules/inbox/inbox.service.difusion-envio.spec.ts › con varios huecos entrega todos los valores a la plantilla y al canal` · `test/broadcasts-content-inbox.e2e-spec.ts › M7, M8, M9: el texto que recibe Meta, persona por persona › M7: Ana recibe «Ana» y quien no tiene nombre recibe «cliente», en el texto que sale y en el mensaje guardado` | Doble: solo Meta (canal simulado con el envío espiado). Base y Redis reales, motor real. La prueba nueva mira el parámetro exacto que recibe Meta y el texto guardado del mensaje, persona por persona: «Ana» y «cliente» (quien no tiene nombre).
| **M8** — Origen columna «saldo»: cada quien recibe el valor de su fila; celda vacía recibe la reserva | probado con doble | `test/broadcasts-import-audience.e2e-spec.ts › M8, M16, R26: filtros y archivo se suman sin repetir; cada quien recibe el valor de su fila, la reserva si la celda está vacía o si entra solo por filtro` · `src/modules/broadcasts/variables.spec.ts › columna del archivo: el valor de su fila, y la reserva si la celda está vacía o no hay fila (R26)` · `test/broadcasts-content-inbox.e2e-spec.ts › M7, M8, M9: el texto que recibe Meta, persona por persona › M8: cada destinatario recibe el valor de su fila; celda vacía o sin fila recibe el texto de reserva` | Doble: solo Meta. La difusión nace con archivo real en la base y sale por el motor real; la prueba mira el parámetro que recibe Meta: «100» y «250» por fila, y «tu saldo» (reserva) para la celda vacía y para quien entra por filtro sin fila en el archivo.
| **M9** — Texto fijo: todos reciben ese texto | probado con doble | `src/modules/broadcasts/variables.spec.ts › el texto fijo es igual para todos, incluso para quien no tiene datos` · `src/modules/inbox/inbox.service.difusion-envio.spec.ts › con varios huecos entrega todos los valores a la plantilla y al canal` · `test/broadcasts-content-inbox.e2e-spec.ts › M7, M8, M9: el texto que recibe Meta, persona por persona › M9: todos reciben el mismo texto fijo, también quien no tiene ningún dato` | Doble: solo Meta. La prueba mira que los tres parámetros salen completos y en orden para cuatro personas, con el texto fijo igual para todas, incluso quien no tiene datos.
| **M10** — Plantilla con imagen sin fija: sin imagen no se avanza; con imagen todos reciben la misma | probado con doble | `` test/broadcasts-create.e2e-spec.ts › M6: un hueco sin origen y una plantilla sin su archivo salen en `missing`; con todo, la difusión no guarda nada de Meta (R34) `` · `e2e/difusiones-enviar.spec.ts › M10: si la plantilla pide imagen y no tiene fija, hay que elegirla o subirla de la biblioteca; sin ella no se avanza` · `test/broadcasts-engine.e2e-spec.ts › R34: el archivo de la cabecera se sube UNA vez por difusión, aunque haya 30 destinatarios y se vuelva a correr el motor` · `src/modules/inbox/inbox.service.difusion-envio.spec.ts › con archivo, 3 destinatarios provocan una sola subida a Meta y los 3 mensajes llevan el mismo identificador` | Doble: la subida del archivo a Meta está espiada; en la pantalla la plantilla con imagen y la biblioteca son fingidas. «No se avanza sin imagen» sí es real en el servidor. |
| **M11** — Con solo filtros no se ofrece «columna del archivo» | probado | `e2e/difusiones-enviar.spec.ts › M6 y M11: un hueco sin origen o con reserva vacía no deja avanzar; «columna del archivo» no se ofrece; la vista previa cambia con los datos` · `e2e/difusiones-archivo.spec.ts › solo se ofrece cuando hay un archivo confirmado; se elige por su título y exige texto de respaldo` · `` test/broadcasts-create.e2e-spec.ts › M11: `COLUMN` sin archivo se rechaza, y con un archivo se exige que la columna exista `` | Pantalla y servidor. |

## Audiencia

| Criterio | Estado | Evidencia | Nota |
|---|---|---|---|
| **M12** — 10 «vip», 4 en «Ganado»: filtrar por los dos da 4 | probado | `test/broadcasts-audience.e2e-spec.ts › M12: 10 «vip» con 4 en «Ganado», filtrados por vip y Ganado, dan 4` · `e2e/difusiones-enviar.spec.ts › M12: el conteo sale del servidor y cambia con los filtros, que se cruzan` | Base real con los números exactos del criterio. En la pantalla, el conteo es el del servidor real con los datos de demostración. |
| **M13** — Archivo con 3 buenas, 1 sin teléfono y 1 repetida: 3 aceptadas y 2 rechazadas con motivo | probado | `test/broadcasts-import.e2e-spec.ts › M13: 3 buenas, 1 sin teléfono y 1 repetida (escrita distinto): se leen 5 filas y se aceptan 3 con 2 rechazadas con su motivo` · `e2e/difusiones-archivo.spec.ts › REAL: un CSV de punta a punta: columnas, muestra, aceptadas y rechazadas con motivo, columna como dato, conteo, programar y cancelar` · `e2e/difusiones-archivo.spec.ts › los tres motivos se dicen en palabras sencillas, con el número de fila` | Con un CSV. No se ha probado un archivo hecho con Excel de verdad (ver «No comprobado»). |
| **M14** — Una celda que empieza por «=» se trata como texto | probado | `src/modules/broadcasts/import-reader.spec.ts › una celda «=…» sale como texto y nunca se evalúa (cadena compartida y en línea)` · `src/modules/broadcasts/import-reader.spec.ts › una celda «=…» sale como texto` · `src/modules/broadcasts/import-reader.spec.ts › una celda con fórmula entrega el valor guardado, no la fórmula` | Es el lector de verdad, con archivos .xlsx y .csv fabricados dentro de la prueba. No pasa por la ruta HTTP ni por un Excel real. |
| **M15** — Teléfono que ya es contacto no se duplica; el nuevo queda a nombre de quien sube; los dos con la etiqueta de la carga | probado | `test/broadcasts-import.e2e-spec.ts › M15: un teléfono que ya es contacto no se duplica y conserva su responsable; el nuevo queda a nombre de quien sube; los dos con la etiqueta` · `test/broadcasts-import.e2e-spec.ts › confirmar dos veces da el mismo resultado y no crea ni etiqueta de más ni audita dos veces` | Base real, por la ruta. |
| **M16** — Quien entra por filtro y por archivo recibe un solo mensaje | probado con doble | `test/broadcasts-import-audience.e2e-spec.ts › M8, M16, R26: filtros y archivo se suman sin repetir; cada quien recibe el valor de su fila, la reserva si la celda está vacía o si entra solo por filtro` · `test/broadcasts-import-audience.e2e-spec.ts › una persona que figura en dos filas del archivo recibe un solo mensaje, con la primera fila` · `test/broadcasts-engine.e2e-spec.ts › M28, M30: 300 pendientes → 300 mensajes únicos, 300 envíos, contadores al día y la difusión FINISHED` | Doble: motor sustituido en la prueba del archivo. Lo que se afirma es que nace una sola fila por persona (base real); que cada fila da un solo mensaje lo demuestra la prueba del motor, con Meta fingido. |
| **M17** — Archivo de otro tipo, o que pasa de tamaño o de filas, se rechaza con mensaje claro y no se carga nada | probado | `test/broadcasts-import.e2e-spec.ts › M17: un archivo que no es .xlsx ni .csv, o vacío, o ausente, se rechaza con el código del lector y su mensaje` · `test/broadcasts-import.e2e-spec.ts › M17: la ruta corta en 5 MB al recibir: responde 413 con el código del lector y no guarda nada` · `src/modules/broadcasts/import-reader.spec.ts › 5 000 filas de datos pasan y 5 001 se rechazan (.xlsx)` · `src/modules/broadcasts/import-reader.spec.ts › 5 000 filas de datos pasan y 5 001 se rechazan (.csv)` · `e2e/difusiones-archivo.spec.ts › antes de subir: tipo, tamaño y archivo vacío se revisan en la pantalla, sin mandar nada` | Tipo y tamaño: por la ruta real. **Filas (5 001): solo en el lector, en unidad**; no hay prueba que suba 5 001 filas por la ruta. |
| **M18** — Asesor con el teléfono de un contacto que no ve: «no se pudo cargar», igual que un inválido | probado | `test/broadcasts-import.e2e-spec.ts › M18: un asesor con el teléfono de un contacto que no ve recibe «no se pudo cargar», igual que con un teléfono inválido, y el contacto no cambia` · `src/modules/identity/identity.service.import.spec.ts › un asesor no puede cargar un contacto que no ve: sale NOT_LOADED, igual que un teléfono inválido, y no se toca` | Base real. Decisión de la persona responsable del 2026-12-06: «dejarlo como está». |

## Revisar, enviar y programar

| Criterio | Estado | Evidencia | Nota |
|---|---|---|---|
| **M19** — 100 con 5 sin teléfono, 3 de baja y 2 bloqueados: 90 reciben y 10 fuera con su motivo; esos 10 no reciben nada | probado con doble | `test/broadcasts-audience.e2e-spec.ts › M19: 100 con 5 sin identificador, 3 de baja y 2 bloqueados da 90 y los tres conteos` · `test/broadcasts-lifecycle.e2e-spec.ts › M19, M21, R37, R42: de 100 candidatos (5 sin identificador, 3 de baja, 2 bloqueados, 1 fusionado) nace SENDING con 90 filas PENDING y los excluidos guardados` · `test/broadcasts-engine.e2e-spec.ts › M19, M22: crear encola solo y el motor envía: de 100 con 10 fuera salen 90 mensajes y los 10 no reciben nada (uno de cada motivo)` · `e2e/difusiones-enviar.spec.ts › M19: el resumen dice cuántos reciben, cuántos quedan fuera y por qué; no hay desplazamiento horizontal` | El resumen (90 y los tres motivos) es real en el servidor. Doble: «no reciben nada» se prueba con Meta fingido (con 4, 3 y 3 fuera, no 5, 3 y 2), y en la pantalla la vista previa es fingida. |
| **M20** — Sin la casilla no pasa nada y se pide marcarla; al marcarla queda quién y cuándo | probado | `` test/broadcasts-lifecycle.e2e-spec.ts › M20, R7: sin `consent` no se crea nada (ni enviando ni programada); con ella queda quién y cuándo `` · `e2e/difusiones-enviar.spec.ts › M20: sin la casilla, Enviar ahora y Programar no hacen nada y piden marcarla; el texto es exacto` · `test/broadcasts-clock.e2e-spec.ts › R7: sin la casilla guardada (quién y cuándo) no arranca, aunque llegue su hora` | Servidor real; en la pantalla la vista previa es fingida pero la casilla y los botones son los reales. |
| **M21** — Audiencia vacía: se rechaza enviar o programar, con el motivo | probado | `test/broadcasts-lifecycle.e2e-spec.ts › M21: una audiencia vacía, o solo de excluidos, se rechaza al enviar y al programar, y no crea nada` · `e2e/difusiones-enviar.spec.ts › M21: audiencia vacía: lo dice y no deja enviar ni programar` | — |
| **M22** — «Enviar ahora» un domingo a las 11 de la noche: sale | probado con doble | `test/broadcasts-engine.e2e-spec.ts › M22: con la fecha congelada en un domingo a las 23:00 (America/Bogota) el motor envía igual: lo que prueba es que no depende del reloj, no que lo consulte` · `test/broadcasts-engine.e2e-spec.ts › M22: ningún archivo del motor lee el día ni la hora para decidir si envía (estructural)` | Doble: fecha congelada (reloj falso) y Meta fingido. La segunda prueba lee el código y comprueba que nada mira día ni hora. |
| **M23** — Una programada sale sola a su hora; antes no sale nada | probado con doble | `test/broadcasts-clock.e2e-spec.ts › M23: antes de la hora no sale nada; a la hora sale con la audiencia de ESE momento y queda auditado sin teléfonos` · `test/broadcasts-lifecycle.e2e-spec.ts › crea las filas y pasa a SENDING con el alcance de quien la creó, no el de un gerente` | Doble: reloj a mano (`tick(hora)`) y Meta fingido. **«Sale sola» no está probado de verdad**: el disparo automático de cada minuto no se ha visto correr (ver «No comprobado»). |
| **M24** — Programar con fecha y hora pasadas: se rechaza | probado | `test/broadcasts-lifecycle.e2e-spec.ts › M24, M25, R38: instante pasado se rechaza; la programada nace sin filas, no se edita y se cancela` · `e2e/difusiones-enviar.spec.ts › M24: programar con fecha pasada se rechaza en pantalla, sin mandar nada` · `e2e/difusiones-enviar.spec.ts › lo que rechaza el servidor al programar también se muestra: hora pasada, a más de un año` | — |
| **M25** — Programada cancelada antes de su hora: no sale nada; **editada: sale con los cambios** | parcial | `test/broadcasts-clock.e2e-spec.ts › M25: una programada cancelada antes de su hora no sale ni crea filas` · `test/broadcasts-lifecycle.e2e-spec.ts › M24, M25, R38: instante pasado se rechaza; la programada nace sin filas, no se edita y se cancela` · `test/broadcasts-lifecycle.e2e-spec.ts › una programada cancelada antes de su hora no crea filas; otra cuenta no la alcanza` · `e2e/difusiones-enviar.spec.ts › REAL: programar a futuro lejano aparece en la lista como Programada y se cancela` | Cancelar: probado (con reloj a mano). **Editar: no hay prueba, porque editar ya no existe** (decisión «sin borradores», regla R38; la prueba afirma que editar responde 404). El texto de M25 en la spec quedó viejo y se contradice con la misma spec («Una programada no se edita»). Falta: corregir M25 en la spec para que hable solo de cancelar. |
| **M26** — La plantilla deja de estar aprobada antes de la hora: no sale y queda cancelada con el motivo | probado con doble | `test/broadcasts-clock.e2e-spec.ts › M26: %s → CANCELED con motivo %s, cero filas y cero mensajes, auditado` · `test/broadcasts-clock.e2e-spec.ts › M26: canal desconectado → CANCELED con motivo CHANNEL; una vez cancelada no vuelve a arrancar aunque el canal se reconecte` · `e2e/difusiones-lista.spec.ts › los cuatro estados, con la fecha en hora de Colombia y el motivo de la cancelación; sin desplazamiento horizontal` | Doble: reloj a mano; en la pantalla la lista es fingida. Las etiquetas de las pruebas ya se corrigieron (antes decían «M29»). |
| **M27** — Cancelar una difusión enviándose: los pendientes no salen y quedan cancelados; los enviados no cambian | probado con doble | `test/broadcasts-lifecycle.e2e-spec.ts › M27: cancelar en curso deja los pendientes CANCELED y no toca los enviados` · `test/broadcasts-engine.e2e-spec.ts › R13: al cancelar a MITAD de un grupo ya reclamado, las filas reclamadas que no habían empezado quedan CANCELED sin mensaje; la difusión queda CANCELED y nunca FINISHED` · `e2e/difusiones-lista.spec.ts › Cancelar pide confirmación; «No» no manda nada y «Sí» cancela la que se eligió` | Ruta y base reales, con 10 destinatarios (no 100) y los estados puestos a mano; el motor con Meta fingido. Decisión V14: pueden salir hasta 6 mensajes que ya iban en camino. |

## Envío

| Criterio | Estado | Evidencia | Nota |
|---|---|---|---|
| **M28** — Difusión a 300: cada persona tiene exactamente un mensaje y queda «terminada» | probado con doble | `test/broadcasts-engine.e2e-spec.ts › M28, M30: 300 pendientes → 300 mensajes únicos, 300 envíos, contadores al día y la difusión FINISHED` · `test/broadcasts-schema.e2e-spec.ts` (difusión y persona únicas en la base) | Doble: Meta fingido. Base y cola reales. Inestable en una corrida completa (180 de 300 al mirar); pasa sola. Más de cinco destinatarios reales no se puede probar hasta verificar el negocio en Meta. |
| **M29** — Reinicio del servidor a mitad de envío: los pendientes salen y nadie recibe dos veces | probado con doble | `test/broadcasts-engine.e2e-spec.ts › apagado: al parar el servidor las filas reclamadas que no empezaron vuelven a PENDING y al retomar nada sale dos veces` · `test/broadcasts-clock.e2e-spec.ts › M29, R12: fila colgada sin mensaje → vuelve a PENDING y sale UNA sola vez; los contadores no se rompen` · `test/broadcasts-clock.e2e-spec.ts › M29: fila colgada con mensaje aceptado por Meta → SENT (un solo conteo); con mensaje fallido → FAILED con motivo fijo y código; la difusión termina` · `test/broadcasts-clock.e2e-spec.ts › R32: fila colgada con mensaje a medias (PENDING sin id de Meta) → FAILED «sin confirmar», el mensaje también FAILED y NO se reenvía` · `test/broadcasts-engine.e2e-spec.ts › R30: la idempotencia es por la llave bc:<fila>: repetir el envío de una fila que vuelve a SENDING no manda otro mensaje ni crea otro` · `test/broadcasts-clock.e2e-spec.ts › R16: una difusión SENDING con pendientes y sin trabajo en la cola vuelve a encolarse sola y termina` | Doble: **el reinicio es simulado** (se llama al apagado del motor dentro de la prueba y se fabrican filas colgadas); Meta fingido; reloj a mano. No se ha matado un proceso de verdad. Las etiquetas de las pruebas ya se corrigieron (antes decían «M23»). Decisión V15: un mensaje a medias tras un corte no se reenvía y se cuenta como fallido. |
| **M30** — Un mensaje que Meta rechaza queda fallido con el motivo de Meta y los demás siguen | probado con doble | `test/broadcasts-engine.e2e-spec.ts › M30: un rechazo no detiene a los demás: la fila rechazada queda FAILED con motivo y código, y suma failed` · `src/modules/broadcasts/sender.spec.ts › un rechazo guarda un motivo fijo y el código, nunca el texto que devolvió Meta` · `src/modules/inbox/inbox.service.difusion-envio.spec.ts › un rechazo devuelve motivo y errorCode, y repetir la llave no vuelve a enviar` | Doble: el rechazo de Meta es fingido (código 131026). Se guarda el código de Meta y un motivo fijo, no el texto de Meta. |
| **M31** — Con una difusión enviándose, un mensaje del chat sale sin esperar | probado con doble | `test/broadcasts-engine.e2e-spec.ts › M31, R35: con 300 difusiones en curso un envío del chat sale en menos de 5 s; el motor nunca pasa de sus envíos a la vez` · `test/broadcasts-engine.e2e-spec.ts › M31: con la cola de difusiones detenida un envío del chat sale sin tocar esa cola (no añade ni toma trabajos), y el trabajo de la difusión espera sin perderse` | Doble: Meta fingido con una demora puesta de 30 ms por envío. Base y cola reales. |

## Bandeja

| Criterio | Estado | Evidencia | Nota |
|---|---|---|---|
| **M32** — El mensaje aparece en el chat con la marca «Difusión: nombre»; el chat no cambia de estado, no suma no leídos, no cambia de responsable | probado con doble | `src/modules/inbox/inbox.service.difusion-envio.spec.ts › lleva la marca de difusión y conserva los botones; la llave es bc:<destinatario>` · `src/modules/inbox/inbox.service.difusion-envio.spec.ts › en un chat que ya está abierto el mensaje se muestra como cualquier envío, sin cambiar estado, no leídos ni responsable` · `src/modules/inbox/inbox.service.difusion-envio.spec.ts › en un chat silencioso (resuelto) no avisa a ninguna pantalla ni toca otros chats; el chat no cambia de estado, no leídos ni responsable` · `test/broadcasts-silent-chat.e2e-spec.ts › una difusión a 3 personas sin chat previo no cambia ninguna cifra de analytics ni la primera página de la API pública; al responder una, cuenta una conversación nueva, una sola vez` · `e2e/difusiones-enviar.spec.ts › M32: un mensaje que viene de una difusión lleva «Difusión: nombre» en su burbuja; los demás, no` | Doble: «el chat no cambia» se afirma con base fingida y Meta fingido; la marca en la pantalla se prueba con mensajes de chat fingidos. No hay una prueba que envíe una difusión y mire el chat real en la pantalla. |
| **M33** — Quien nunca escribió no aparece en la bandeja; al responder, su chat entra con el mensaje de la difusión arriba | probado con doble | `test/inbox-broadcast-send.e2e-spec.ts › ensureQuietConversation tres veces a la vez para una persona sin chats: un solo chat, resuelto y sin no leídos` · `test/inbox-broadcast-send.e2e-spec.ts › tras enviarle la difusión al chat silencioso, su respuesta lo reabre: mismo chat, ya no resuelto, y message.received lleva broadcastId` · `src/modules/inbox/inbox.service.chat-silencioso.spec.ts › un chat resuelto no entra en ninguna vista de la bandeja` · `src/modules/inbox/inbox.service.chat-silencioso.spec.ts › el chat reabierto muestra el mensaje de difusión antes de la respuesta` · `test/broadcasts-silent-chat.e2e-spec.ts › una difusión a 3 personas sin chat previo no cambia ninguna cifra de analytics ni la primera página de la API pública; al responder una, cuenta una conversación nueva, una sola vez` · `test/broadcasts-content-inbox.e2e-spec.ts › Difusiones: lo que sale y lo que se ve en la bandeja (cierre, e2e) › M33: tras recibir la difusión, el chat existe en la base pero no sale en NINGUNA vista de la bandeja ni suma no leídos` · `test/broadcasts-content-inbox.e2e-spec.ts › Difusiones: lo que sale y lo que se ve en la bandeja (cierre, e2e) › M33: al responder, su MISMO chat entra a la bandeja y al pedir sus mensajes el de la difusión va antes que la respuesta` | Base real y motor real; solo Meta fingido (canal simulado). Las pruebas nuevas listan la bandeja real (`inbox.list`) en cada vista (sin responder, sin leer, mías, sin asignar, vencidas, bot, entregadas por la IA, todas) y en archivadas, bloqueados, favoritos y búsqueda por nombre: el chat no sale; los contadores `counts()` quedan en 0 y los chats sin leer en 0. Luego la respuesta entra por `ingestInbound`: sale el MISMO chat y sus mensajes traen primero el de la difusión y después la respuesta. **Sigue sin probar:** la pantalla de la bandeja (se usa el servicio, no el navegador); que al reabrir se cree la oportunidad y corra la automatización (se prueba el evento, no sus efectos; la prueba solo ve el aviso de «cuenta sin embudo» en el registro). Pendiente la confirmación de la persona responsable con capturas (V1).

## Resumen de la difusión

| Criterio | Estado | Evidencia | Nota |
|---|---|---|---|
| **M34** — 10 personas, 9 aceptadas, 8 entregadas, 5 vistas, 2 fallidas y 3 respuestas: la fila muestra 10, 9, 8, 5, 2 y 3 con su porcentaje | probado con doble | `test/broadcasts-counters.e2e-spec.ts › M34: 10 personas, 9 aceptadas, 8 entregadas, 5 vistas, 2 fallidas en total y 3 respuestas → 10, 9, 8, 5, 2 y 3` · `src/modules/broadcasts/counters.spec.ts › el caso de 10 da 10, 9, 8, 5, 2 y 3, con su porcentaje` · `e2e/difusiones-lista.spec.ts › M34: una difusión a 10 muestra 10, 9, 8, 5, 2 y 3, cada uno con su porcentaje; de fallidos solo cantidad y porcentaje, sin enlace` | Doble: los estados de Meta se inyectan a mano (base real); en la pantalla la lista es fingida con la forma del servidor. «Destinatarios» va sin porcentaje (decisión V25). |
| **M35** — De los fallidos solo cantidad y porcentaje; ninguna pantalla muestra motivos ni personas | probado con doble | `test/broadcasts-counters.e2e-spec.ts › M34: 10 personas, 9 aceptadas, 8 entregadas, 5 vistas, 2 fallidas en total y 3 respuestas → 10, 9, 8, 5, 2 y 3` · `src/modules/broadcasts/counters.spec.ts › el aviso no lleva motivos ni personas, solo números` · `e2e/difusiones-lista.spec.ts › M34: una difusión a 10 muestra 10, 9, 8, 5, 2 y 3, cada uno con su porcentaje; de fallidos solo cantidad y porcentaje, sin enlace` | No hay prueba con nombre propio «M35»: se afirma dentro de las de M34. El servidor real no devuelve motivos ni personas en ver ni en la lista; la pantalla (lista fingida) no tiene enlace ni botón en fallidos. |
| **M36** — Con la lista abierta, los números de una difusión enviándose cambian sin recargar | probado con doble | `e2e/difusiones-lista.spec.ts › M36: la fila cambia sin recargar cuando llega el aviso en vivo (Socket.IO simulado con la forma del servidor)` · `e2e/difusiones-lista.spec.ts › M36 con el servidor real: si la cancelan desde otro lado, la fila cambia sin recargar` · `` test/broadcasts-counters.e2e-spec.ts › A2: cerrar una fila, cancelar y vencer pendientes también avisan en vivo `broadcast.updated`, con el estado y los números nuevos `` · `` test/broadcasts-counters.e2e-spec.ts › R4: `broadcast.updated` llega solo a quien puede ver la difusión `` | Doble: los **números** cambian con un socket simulado. Con el servidor real solo se prueba el cambio a «Cancelada», y esa prueba se salta si no está la variable `E2E_API_URL`; no comprobé si corrió en los controles. Números cambiando en vivo durante un envío de verdad: sin ver. |
| **M37** — Lista con 200 difusiones, una a 5 000: responde igual de rápido que con difusiones pequeñas | probado con doble | `` test/broadcasts-counters.e2e-spec.ts › M37: `list` con 200 difusiones y una de 5 000 destinatarios hace 0 consultas a destinatarios y un número acotado de consultas (no una por difusión) `` | Base real, con las difusiones y las 5 000 filas fabricadas a mano (sin envío). Afirma: 0 consultas a destinatarios, 5 consultas o menos, y menos de 5 s. **No compara** contra la lista pequeña: la comparación «menos de 2 veces» que pedía el plan se quitó porque dependía de la carga de la máquina. Mide el servicio, no la ruta ni la pantalla. |

## No romper

| Criterio | Estado | Evidencia | Nota |
|---|---|---|---|
| **M38** — Las pruebas de chat, plantillas, automatizaciones y recordatorios siguen pasando | parcial | Suite completa, ver «Controles»: unidad del servidor 2 017 de 2 017; e2e del servidor 418 de 420 | Servidor: bien; las 2 que fallan son de `test/notification-preferences.e2e-spec.ts` (avisos), no de chat, plantillas, automatizaciones ni recordatorios. **Falta:** la suite completa de pantallas (65 archivos) no se corrió en el cierre; solo difusiones y humo. Hay 2 pruebas de pantalla de plantillas que fallan desde antes (`plantillas-selector-ux` C11 y `plantillas` A13/A16, decisión V26): no las causa difusiones según la lectura del código, pero no se comprobó con una corrida. Inestables vistos alguna vez: `inbox-search`, `templates` A2/A15. |

## Prueba real con Meta

**Hecha en parte: 1 envío de los 4 previstos.** La persona responsable decidió el 2026-12-07 no hacer más envíos reales con esta versión, porque la entrega 7 cambia dónde se importan los contactos y cómo se elige la audiencia; la prueba completa se repetirá cuando eso esté construido.

Datos de la sesión: servidor de desarrollo `redzy.agenciaredzilla.cloud` · empresa «Redzilla Demo» · canal «WhatsApp Meta Pruebas» · rama desplegada `desarrollo` con la entrega 5 (PR 142) · fecha 2026-12-06.

| # | Envío | Plantilla | Destinatarios (últimos 4 dígitos) | Resultado en pantalla | Quién lo vio |
|---|---|---|---|---|---|
| 4 | Archivo + imagen («Prueba real por archivo 6 dic») | `prueba_plantilla_imagen` (imagen fija `precios.jpeg`, saludo desde la columna «Nombre» del archivo) | 6414, 3892, 2928, 9673, 2895 | 5 destinatarios, 5 enviados, 0 fallidos, estado «Terminada»; «Entregados» subió solo de 1 a 3 sin recargar | La persona responsable pulsó «Enviar ahora» y confirmó: «la prueba que se hizo de masivos funcionó» |
| 1 | Filtros + texto con datos | — | — | NO HECHO (solo se autorizó la plantilla con imagen) | — |
| 2 | Filtros + imagen | misma | mismos 5 | NO HECHO: quedó armado en pantalla (5 personas por la etiqueta de la carga) y no se envió | — |
| 3 | Archivo + texto con datos | — | — | NO HECHO | — |

Lo que este envío sí mostró en real: leer un CSV en el servidor desplegado (5 filas, 5 aceptadas), columnas propuestas solas, saludo tomado de una columna del archivo, envío por Meta aceptado para los 5 y contadores que cambian en vivo.

Lo que NO quedó registrado ni visto: los identificadores de mensaje de Meta (la pantalla no los muestra y no hubo acceso a la base del servidor); la hora exacta de cada mensaje; el detalle de qué recibió cada teléfono (la confirmación de la persona responsable fue general); una programada disparada por el reloj real; la respuesta que reabre el chat (M33) en real.

## Controles

Verificados por el coordinador. Las filas del backend se repitieron sobre `a1eb793` (rama de cierre); las demás son de `a3fa7dc`.

| Dónde | Control | Resultado |
|---|---|---|
| backend | `pnpm lint` | 0 errores |
| backend | `pnpm test` (unidad) | 2 019 de 2 019 |
| backend | `pnpm test:e2e` | 425 de 425, dos corridas seguidas (arregladas las 2 de avisos y la intermitente del motor, que contaba un envío de otra prueba) |
| backend | `pnpm build` | bien |
| frontend | `pnpm lint` | 0 errores |
| frontend | `tsc --noEmit` | limpio |
| frontend | `pnpm build` | bien |
| frontend | Playwright, difusiones + humo, por ancho (1440, 1366, 1024, 390, 360) | 170 / 170 / 170 / 172 / 172 pasan, 0 fallos |
| frontend | Playwright, suite COMPLETA (67 archivos), solo ancho 1440 | 433 pasan, 7 se saltan, 0 fallos (2 h). Los otros cuatro anchos NO se corrieron: la corrida se cortó y no se repitió porque la entrega 7 cambia estas pantallas |

**Arreglado en la entrega 6.** Los 2 fallos de avisos eran pruebas desactualizadas (faltaba el «silencio general»); las 3 de pantalla de plantillas fallaban porque el chat de demostración de Jorge nacía resuelto y ya no se ve en ninguna vista (se corrigió la semilla y el dato local).

## No comprobado

Copiado de `progress/difusiones.md`, «Entrega 5 — cierre»:

- Un archivo hecho con Excel de verdad (no hay Excel en la máquina).
- Un envío real por Meta.
- Redis caído de verdad.
- El candado y la fila con varios procesos del servidor (la fila es por proceso).
- 20 confirmaciones simultáneas.
- Modo oscuro.
- Lector de pantalla.
- Un archivo de 5 000 filas por HTTP desde la pantalla.
- El barrido horario real (solo se llamó a la función).

Añadido al armar esta matriz (viene de cierres anteriores y sigue sin comprobar): el disparo automático del reloj de cada minuto (afecta a M23, M26 y M29) y los números en vivo durante un envío de verdad en un navegador (M36).

## Veredicto: CIERRE PARCIAL (2026-12-07)

T19 no se cumple entera y no se va a completar con esta versión, por decisión de la persona responsable: la entrega 7 mueve la importación a Contactos, quita el archivo de la audiencia y trae campos personalizados y visibilidad por rol. Los criterios de archivo como audiencia (M14 a M18 y la variable de columna de M8) cambiarán con esa entrega.

Queda hecho y sirve para lo que sigue: servidor en 0 fallos, pruebas nuevas de M7 a M9 y M33 contra la base real, suite completa de pantalla en 1440 sin fallos y un envío real por archivo con imagen.

Queda pendiente para la verificación de la entrega 7: la prueba real completa (filtros, programada por el reloj real, identificadores de Meta, respuesta que reabre el chat) y la suite completa de pantalla en los cinco anchos.
