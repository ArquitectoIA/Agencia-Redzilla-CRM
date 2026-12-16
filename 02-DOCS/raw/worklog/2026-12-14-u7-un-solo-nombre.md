# 2026-12-14 · U7 · Un solo nombre para la IA

## Qué
El asistente se llama «Redzy» en todo el producto. PR https://github.com/RedzyMaster/Agencia-Redzilla-CRM/pull/285 hacia `desarrollo`.

## Por qué
Convivían «Bot», «IA», «Agente» y «Redzy». Las agencias con marca propia también ven «Redzy» (decisión de la
persona responsable, en `wiki/sdd/decisions.md`).

## Archivos
Textos de `backend/src` y `frontend/src`, pruebas afectadas y `frontend/e2e/un-solo-nombre.spec.ts`.
Detalle y evidencia en `wiki/ftd/u7-un-solo-nombre.md`.

## Resultado
Backend y web en verde. Quedan 8 pruebas de pantalla que fallan igual en `desarrollo` sin este cambio:
`embudo.spec.ts` (459, 721, 780, 800), `nombre-del-asesor`, `etiquetas-del-sistema`, `fila-lista` y
`secciones-de-filtros`.

## Siguiente
La persona responsable revisa y fusiona el PR.
