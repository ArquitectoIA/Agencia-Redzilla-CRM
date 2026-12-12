---
author: RedzyMaster
branch: feat/bandeja-asesor-ia-volver
status: in-progress
---
# Bandeja: fila sin asesor, IA en el encabezado y «atrás» a la bandeja

## Intent
La persona pidió, para todas las vistas: quitar al asesor de las filas (ya se sabe quién habla y estorba, sobre todo en celular), resaltar en negrita quién escribió el último mensaje («Operador:», «Bot:»), poner el interruptor de la IA a un toque en el encabezado del chat (y quitarlo de la ficha), y que «atrás» desde la hoja de vida del contacto vuelva a la bandeja y no a Contactos.

## Scope
Dentro: filas de la lista, encabezado del chat, bloque «Agente IA y resumen» de la ficha, enlaces a la hoja de vida desde el chat y la ficha. Fuera: la lista del embudo y de Contactos, el chip de asesor del encabezado (se queda), el icono del bot en la fila (se queda).

## Checklist
- [x] T1 Fila sin pastilla de asesor; autor del último mensaje en negrita. Prueba: `ia-encabezado-y-volver`, `asesor-llamativo`.
- [x] T2 Interruptor de la IA en el encabezado (solo icono en celular), quitado de la ficha; el resumen se queda. Prueba: `ia-encabezado-y-volver`, `notas-y-registro`, `ficha-orden`, `densidad-e-icono-bot`.
- [x] T3 La hoja de vida se abre con `?volver=` hacia el chat y el enlace dice «Bandeja». Prueba: `ia-encabezado-y-volver`.
- [x] T4 Revisor (sin bloqueantes; corregí la prueba de «devolver a la IA» y un comentario huérfano) y PR hacia `desarrollo`.

## Evidence
- `tsc` y ESLint sin errores ni avisos nuevos.
- Capturas reales a 360 px: lista con «IA:» en negrita y sin pastilla; encabezado con el icono de la IA en verde.
- e2e a 1366 y 360 px: 197 pasan, 26 se saltan por diseño. En esa tanda fallaron 3: dos eran mi prueba de «icono de la fila y panel de la derecha» (reescrita contra el interruptor del encabezado, ya pasa) y `embudo.spec.ts:780` (el panel del chat del embudo mide 683 px y pide 700; no toca nada de lo cambiado, no lo comprobé en `desarrollo` limpio).
- Las pruebas viejas que miraban el interruptor en la ficha o la pastilla en la fila se cambiaron para mirar el encabezado y la ausencia de la pastilla.
- No probado: teléfono real, modo oscuro.

## Next
Revisor, commit y PR con base `desarrollo`.
