---
author: RedzyMaster
branch: feat/bandeja-errores-al-final
status: in-progress
---

# Bandeja: los errores van al final de la ficha, con scroll

## Intent
Con varios errores (imagen, documento y videos que no se enviaron) el bloque «Errores recientes» ocupaba media ficha y empujaba lo importante hacia abajo. La persona pidió dejarlo de último y con una lista que se baje con scroll, viéndose unos 3 a la vez.

## Scope
- `contact-sidebar.tsx`: el bloque de errores pasa de primero a **último** (después de «Oportunidad y notas»). Sigue apareciendo solo si hay errores o si los mensajes no cargaron, y no se recuerda plegado.
- La lista de errores tiene altura máxima (`max-h-72`, unos 3 errores) y scroll por dentro; se puede enfocar con el teclado.
- Fuera: cambiar qué cuenta como error, el texto de cada error, el resto de bloques.

## Checklist
- [x] Pruebas: errores al final (`ficha-orden.spec.ts`), scroll con muchos errores y sin scroll con pocos
- [x] Bloque movido y lista con scroll
- [x] Controles: tsc limpio, eslint 0 errores (1 aviso viejo de `<img>`), pruebas de la ficha en 5 anchos
- [x] Revisión independiente (`rsc risk` nivel 2, panel de 3): seguridad sin hallazgos; corrección sin bloqueos; pruebas con huecos, cerrados
- [ ] PR con base `desarrollo`

## Evidence
- `ficha-orden` y `errores-ficha` en los 5 anchos: 65 pasan. Las demás pruebas de la ficha (`ficha-y-menu`, `notas-y-registro`, `densidad-e-icono-bot`, `requiere-asesor`, `errores-de-la-conversacion`) pasan en 4 anchos con este mismo código de pantalla (el 5.º, `movil-360`, ya pasó con el rediseño anterior; solo se movió un bloque).
- Las pruebas nuevas fallan con la ficha anterior (3 de 3) y matan tres fallos probados a propósito: lista sin scroll real (`overflow-hidden`), altura fija (`h-72`) y altura demasiado baja (`max-h-48`).
- Captura real con 6 errores: errores de último, lista cortada en unos 3-4 con el siguiente asomando, que avisa de que se baja.

## Hallazgos de la revisión y qué se hizo
- Pruebas: el scroll se movía por código y no como una persona → ahora con la rueda del mouse; un solo error sin hueco vacío; «de a 3» y altura entre 240 y 300 px; Errores como bloque propio, debajo de lo comercial; textos viejos que decían «arriba».
- Aceptado sin cambio: con errores cortos caben hasta 5 sin scroll (con errores largos, como los reales, caben unos 3). Scroll anidado sin `overscroll-contain`: al llegar al final de la lista sigue el scroll de la ficha, no atrapa. Un error urgente queda más abajo en una ficha larga: es lo pedido.

## Next
PR con base `desarrollo`.
