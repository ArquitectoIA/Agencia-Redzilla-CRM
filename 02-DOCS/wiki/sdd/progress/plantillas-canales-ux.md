---
type: progress
title: Avance — plantillas-canales-ux
description: Estado de las tareas y evidencia de las mejoras de uso de plantillas (Bandeja y Ajustes) y canales.
tags: [sdd, progress, ux, plantillas, canales, bandeja]
timestamp: 2026-12-04T23:00:00Z
topic: sdd
slug: plantillas-canales-ux
branch: feat/ux-plantillas-ajustes
---

# Avance — plantillas-canales-ux

| Tarea | Estado |
|---|---|
| T1 ayudas puras y `Aviso` | hecho |
| T2 selector: buscador, filtro, filas y estados (C1–C4, C10) | hecho |
| T3 selector: datos, lo que falta, foco, avisos y móvil (C5–C9) | hecho |
| T4 aviso de 24 h y nombre legible en el chat (C11–C13) | hecho |
| T5 Canales (C20–C27) | hecho |
| T6–T7 Plantillas en Ajustes (C30–C35) | hecho |

## Entrega 1 — evidencia (2026-12-04)
- `rsc risk --base origin/desarrollo`: nivel 1, un revisor, sin aprobación humana obligatoria.
- Revisión independiente (lente de corrección): sin bloqueos. Corregido: el enlace a Ajustes → Canales no abría esa pestaña (ahora `/ajustes?tab=canales` la abre, adelantando parte de C20); «Otra plantilla» se podía pulsar con un envío en curso y se perdía el aviso; contraste del dato resaltado; el texto «Falta: …» ya no se anuncia en cada tecla; foco cuando solo falta el archivo; la prueba de C9 ahora exige que el contenido no quepa.
- Decidido y no cambiado: si el envío falla, el motivo sale en la ventana y también en el aviso emergente que ya existía.
- `e2e/plantillas-selector-ux.spec.ts`: contra el código anterior fallaban los 13 casos; con el cambio pasan los 13 en 1440, 1024, 390 y 360 px (1366 no se corrió limpio: dos corridas chocaron en el mismo servidor).
- Corrida final de `plantillas`, `plantillas-gestion`, `plantillas-selector-ux`, `canales` y `recordatorio` en 1440 y 360: 111 de 114; tras corregir un desborde a 360 px con un dato muy largo, solo falla A7 (ver Q1). `pnpm lint` sin errores y `pnpm build` bien.
- No se corrió la batería completa de Playwright: depende de datos de demostración recientes (Q1).
- Panel de cierre de tres lentes (el control de subida compara contra `main` y lo clasifica nivel 2 por las migraciones que `desarrollo` ya trae; contra `desarrollo` este cambio es nivel 1). Corrección: sin hallazgos. Seguridad: sin hallazgos. Pruebas: sin bloqueos; se reforzaron C1 (búsqueda sin tildes, por nombre de Meta y por pie) y C7 (foco en el primer dato vacío cuando el primero ya viene lleno). 28 de 28 en 1440 y 360 px tras el refuerzo.
- Anotado sin cambiar: con solo plantillas de promoción y de autenticación, el filtro «Utilidad» queda vacío; el cierre de la ventana se calcula con el reloj del navegador.
- El pie fijo del botón va dentro del selector; `Dialog` no se tocó (el plan lo preveía en `Dialog`).

## Entrega 2 — evidencia (2026-12-04)
- Rama `feat/ux-canales`, apilada sobre la entrega 1 (PR #103): hasta que esa se integre, la PR muestra también sus cambios.
- `e2e/canales-ux.spec.ts`: contra el código anterior fallaban los 12 casos. Con el cambio, `canales-ux` y `canales` pasan 110 de 110 en los cinco anchos (1440, 1366, 1024, 390 y 360). `pnpm lint` sin errores y `pnpm build` bien.
- Panel de tres lentes sobre el primer commit. Seguridad: sin bloqueos; el token ya no se queda en la memoria de la pantalla después de enviarlo (`gcTime: 0`). Corrección: sin bloqueos; C25 solo alcanzaba a números reales, ahora se le cambia el nombre a cualquier canal. Pruebas: faltaba la del estado de carga (bloqueante); añadida, junto con lo que viaja al conectar (espacios, número visible, de prueba, chat web), el error al desactivar, el interruptor en espera y lo que ve quien no administra.
- Cambió una prueba ya aprobada de `canales.spec.ts`: «los números simulados no se editan» pasa a «a un número de prueba solo se le cambia el nombre: no tiene cuenta ni token».
- `Dialog` ya no deja un hueco vacío cuando no tiene contenido (ventana de confirmación).
- Anotado sin cambiar: si conectar falla, el motivo sale en la ventana y en el aviso emergente; al pulsar «Ajustes» en el menú estando en `/ajustes?tab=canales`, la dirección pierde la pestaña aunque la pantalla siga en ella; el servidor no limita el largo del ID ni del token al crear un canal (fuera de esta entrega).
- Segunda ronda del panel, solo sobre lo nuevo (correcciones y unión con `desarrollo`): tres lentes sin bloqueos. Se añadió el caso de chat web conectado directamente y una espera en C25. Tras unir `desarrollo` (chocaba el globo de mensaje: se conservan el nombre del asesor y el nombre legible de la plantilla): `canales-ux`, `canales` y `plantillas-selector-ux` 72 de 72 en 1440 y 360 px; lint y build bien.
- No se corrió la batería completa de Playwright (Q1).

## Entrega 3 — evidencia (2026-12-04)
- Rama `feat/ux-plantillas-ajustes`, apilada sobre la entrega 2 (PR #105).
- Pruebas C30–C35 añadidas a `e2e/plantillas-gestion.spec.ts`: contra el código anterior fallaban las 7 iniciales.
- Panel de tres lentes. Seguridad: sin hallazgos. Corrección: sin bloqueos; corregido que se pudiera descartar con un guardado en curso (se perdía el aviso), que «Quitar filtros» solo saliera sin resultados, y que un fallo al recargar tapara la lista ya cargada. Pruebas: sin bloqueos; reforzadas C31 (solo dos etiquetas), C33 (texto propio del componente compartido), C34 (encabezado, archivo, pie y botones) y C35 (solo un archivo; escribir y deshacer).
- Corrida final de `plantillas-gestion`, `plantillas`, `plantillas-selector-ux`, `canales-ux` y `canales` en los cinco anchos: 343 de 365; con sesión fresca en el tramo de 360 px que cayó por sesión caducada, solo falla A7 (Q1). C35 repetida 4 veces por ancho: 20 de 20 tras corregir una carrera (el aviso de cambios se actualiza antes de pintar). `pnpm lint` sin errores y `pnpm build` bien.
- Cambiaron tres pruebas ya aprobadas: el nombre visible pasa a «Seguimiento general»; en B8/B9/B31 y A17 el detalle se lee tras abrir la fila.
- Anotado sin cambiar: el contador se anuncia en cada tecla; los errores de botones en conjunto y de la cuenta no mueven el foco (sí salen en «Qué falta»); el formulario se comprobó con pruebas automáticas, no a la vista (la demo local no tiene permiso de gestión con número real).

## Cola de decisiones
- [review-after] Q1 — Los datos de demostración locales envejecen: con la base sembrada hace días, las pruebas que escriben en el chat de Carlos (compositor, adjuntos y otras) fallan porque su ventana de 24 h ya cerró, y `plantillas.spec.ts` A7 no encuentra `aviso_horario`. Se arregla con `pnpm db:reset` en `backend/`, que borra la base local: lo decide la persona responsable. T2–T4.
- [review-after] Q2 — La entrega 1 suma unas 550 líneas de código y pruebas, por encima de las 400 del presupuesto; la mitad son pruebas. T1–T4.
- [review-after] Q3 — Los números de prueba y el chat web ahora muestran el lápiz de editar (solo para el nombre); antes no se podían editar y una prueba aprobada lo afirmaba. Registrado en la evidencia de la entrega 2. T5.
- [review-after] Q4 — En la lista de plantillas, la explicación del archivo, lo que Redzy aún no maneja y los números que la usan pasan a leerse al abrir la fila; dos pruebas aprobadas se ajustaron para abrirla antes. T6.
