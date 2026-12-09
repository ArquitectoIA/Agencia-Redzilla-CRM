---
author: RedzyMaster
branch: feat/bandeja-ficha-lateral
status: in-progress
---

# Bandeja: ficha lateral ordenada como el boceto

## Intent
La ficha lateral eran 9 tarjetas sueltas del mismo peso: el ojo no sabía por dónde empezar, la IA estaba en dos sitios y lo importante (quién es el cliente) quedaba enterrado. La persona mandó un boceto con 6 bloques y pidió una propuesta para mejorarlo.

## Scope
- Orden de arriba abajo: **Errores** (solo si los hay, en rojo) → **Identidad** (avatar, nombre, teléfono y canal; siempre a la vista) → **Agente IA y resumen** (interruptor y resumen juntos) → **Origen** → **Medios y archivos** (contadores y últimas 6 fotos) → **Oportunidad y notas** (oportunidad, precalificación y notas en una tarjeta).
- Mismo título, icono y espacio en todos los bloques; se pliegan y el navegador recuerda cómo se dejaron.
- Fuera: llamadas en el historial (hoy no se registran llamadas en ningún sitio), cambiar datos del servidor, cambiar la ficha de contacto completa (`/contactos/...`).

## Decisiones
- **Errores solo si los hay** (decidido por la persona). Esto revierte la decisión anterior de `bandeja-errores-siempre-visible`, hecha porque un chat sano sin bloque parecía «no desplegado». Si vuelve a confundir, basta con volver a pintar el bloque siempre.
- **Medios y archivos** sustituye a «Historial: llamadas, medios y archivos» del boceto: las llamadas no existen aún; se añaden cuando se registren.
- Los stickers y lo que falló al enviarse no cuentan como medios.

## Checklist
- [x] Lógica de «medios del chat» aparte (`lib/medios-del-chat.ts`)
- [x] Ficha reordenada (`contact-sidebar.tsx`) y bloque nuevo (`ficha-historial.tsx`)
- [x] Pruebas en pantalla: `ficha-orden.spec.ts` (nueva) y `errores-ficha.spec.ts` (actualizada)
- [x] Controles: tsc limpio, eslint 0 errores (1 aviso viejo de `<img>`), pruebas de la ficha en 5 anchos
- [x] Revisión independiente (`rsc risk` nivel 2, panel de 3): seguridad sin hallazgos; corrección y pruebas con hallazgos aceptados y corregidos (abajo)
- [ ] PR con base `desarrollo`

## Evidence
- `ficha-orden.spec.ts` (nueva, 8 pruebas), `errores-ficha`, `ficha-y-menu`, `notas-y-registro`, `densidad-e-icono-bot`, `requiere-asesor` y `errores-de-la-conversacion` en los 5 anchos: pasan todas (en `movil-360` la primera pasada cayó por el límite de peticiones tras muchos inicios de sesión seguidos; repetido solo ese ancho: 39 pasan, 12 saltadas, 0 fallos).
- Con el panel anterior fallan 6 de las 7 pruebas de la primera versión; las nuevas pruebas matan los mutantes «plural siempre en plural», «no excluir subidas en curso» y «sin tope de 6 fotos».
- Captura real del panel en 1440: coincide con el boceto (Identidad, IA con resumen, Origen, Medios y archivos, Oportunidad y notas).

## Hallazgos de la revisión y qué se hizo
- Los contadores de «Medios y archivos» solo miran los últimos 60 mensajes cargados (el chat carga por páginas): ahora dice «En los últimos mensajes del chat» y el texto vacío no afirma nada de todo el chat.
- Plegar se recordaba también en «Errores» y en el interruptor de la IA: ahora esos dos vuelven siempre abiertos.
- Sin nombre ni teléfono: «Sin nombre» en vez de «—».
- Pruebas añadidas: plural exacto, subidas en curso, tope de 6, audio y video, clave de plegado por bloque, Errores no queda plegado, fallo de carga, Identidad sin plegar.
- Aceptados sin cambio: Escape con la foto ampliada en ficha superpuesta cierra también la ficha (nit); el bloque comercial se ve siempre aunque esté vacío para quien solo puede mirar (nit).
- Pregunta anterior al cambio, no resuelta aquí: si la API rechaza «Regenerar resumen» y «Unir contactos» para quien solo puede mirar.

## Next
PR con base `desarrollo`. Después, llamadas en el historial cuando se registren.
