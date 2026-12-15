---
author: RedzyMaster
branch: fix/u7-un-solo-nombre
status: in-progress
---
# U7 · Un solo nombre para la IA

## Intent
El asistente se llama «Redzy» en todo el producto. Hoy conviven «Bot», «IA», «Agente» y «Redzy»
(tarea U7 de `producto/etapa-01-tareas.md`, módulo M6 del PRD).

## Scope
Dentro: textos que ve el cliente en la web, notas del sistema, avisos, errores, exportaciones y la
documentación de la API pública. Las agencias con marca propia también ven «Redzy» (decidido por la
persona responsable).

Fuera:
- El nombre que cada cuenta puso a su agente (`AiAgentConfig.name`).
- «Bot» cuando marca un flujo o mensaje automático (autor `SYSTEM`).
- «IA» como tecnología: gasto, proveedores, llaves. «IA incluida» y «Mi propia IA» al elegir motor.
- Panel interno `/admin`, páginas de ingreso y privacidad, instrucciones internas al modelo.
- Notas, tareas y motivos ya guardados: conservan el texto viejo.

## Checklist
- [x] Backend: notas, motivos, avisos, errores y exportaciones dicen «Redzy» — prueba: Vitest
- [x] Web: menú, pantalla del asistente, bandeja, contactos, embudo, resumen e informes — prueba: Playwright a 1366 y 375
- [x] El aviso de tope agotado reconoce la frase nueva y la vieja — prueba: `ia-agotada.spec.ts`
- [x] Pruebas existentes actualizadas — prueba: corrida de las afectadas
- [x] Lint, pruebas y build limpios en backend y web
- [x] Capturas a 375 y 1366 y estándar de celular revisado punto por punto

## Evidence
Entorno propio: base `redzy_e2e_u7` (y `redzy_e2e_u7b`, `u7c` para repetir con datos limpios), Redis `/4`,
API 4204, web 3204. Con `desarrollo` ya unido (incluye «Conecta tu IA»):
- Backend: Vitest 240 archivos / 2852 pruebas, `oxlint` y `nest build` sin errores.
- Web: `tsc`, `eslint` (0 errores, 5 avisos que ya estaban) y `next build` sin errores.
- Playwright afectadas a 1366 y 375 (508): 428 pasan, 63 omitidas, 17 fallaron. De esas, 9 pasan tras
  devolver la frase «nunca habla con clientes» y repetir con datos limpios; las 8 restantes fallan igual
  en `desarrollo` sin este cambio: `embudo.spec.ts` 459, 721, 780 y 800; `nombre-del-asesor`;
  `etiquetas-del-sistema` 57, `fila-lista` 26 y `secciones-de-filtros` 22 (las tres a 375).
- Repetición final de `un-solo-nombre`, `ia-agotada`, `ia-conecta-tu-ia`, `ia-agente-pestanas` e
  `ia-proveedores`: 83 pasan y 1 fallo intermitente de la prueba nueva, corregido (18 de 18 al repetirla).
- Tras unir de nuevo `desarrollo` (U6, D4, U2, U4, U8, A3; 6 cruces, resueltos con la estructura nueva y el nombre «Redzy», más 4 textos de «Preguntas sin respuesta» y la ayuda de «Avanzado»): Vitest 248 archivos / 2942 pruebas (una, la de claves VAPID, se atrasa bajo carga y pasa sola), `oxlint`, `nest build`, `tsc`, `eslint` (0 errores) y `next build` sin errores. Playwright afectadas a 1366 y 375 (478): 416 pasan; las 14 fallas quedaron en 5 con base limpia: 4 que ya fallaban en `desarrollo` y `filtros.spec.ts:44` (a 1366), que pasa 1 de 4 veces con el mismo código y falla porque «atrás» sale a `about:blank`; no toca nombres.
- No ejecutado: la batería completa de Playwright (todas las pantallas y los seis anchos).
- Revisión independiente (riesgo nivel 1): sus hallazgos quedaron corregidos, salvo la descripción
  «agente de IA» de la vista previa de enlaces, que es parte de las páginas públicas.

## Estándar de celular
Cumple: probado a 375 y 1366; sin desplazamiento lateral; los rótulos nuevos caben; barra inferior y
barra de escribir libres; prueba de Playwright en celular y computador.
Sin cambios en esta tarea: teclado, formularios, ventanas emergentes, contraste y tiempos de respuesta.
No cumple y ya era así: el interruptor de Redzy en el encabezado del chat mide 32 px y las filas del menú
del celular 36 px (se piden 44).

## Next
Revisar y fusionar el PR hacia `desarrollo`.
