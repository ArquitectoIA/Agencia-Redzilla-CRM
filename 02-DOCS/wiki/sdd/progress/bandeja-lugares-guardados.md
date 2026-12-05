---
type: progress
title: Avance — Lugares guardados
slug: bandeja-lugares-guardados
timestamp: 2026-12-05T23:30:00Z
topic: sdd
---

# Avance — Lugares guardados

Spec aprobada por la persona responsable (chat, 2026-12-05). Plan: [plans/bandeja-lugares-guardados.md](../plans/bandeja-lugares-guardados.md).

## T001–T006 — completas
- rojo: 16 pruebas del servicio fallaron con el servicio vacío; 7 del controlador fallaron sin esquema; 9 de pantalla fallaron sin la lista.
- verde: servidor 134 archivos / 1494 pruebas; pantalla 85 de 85 (17 pruebas × 5 tamaños, con las de ubicación de la tanda anterior); `tsc` y `eslint` limpios.
- migración: aplicada desde cero en una base nueva y comparada con el esquema: «No difference detected».
- servidor real (base de pruebas, API en 4200): gerente crea 201; nombre repetido 409; fuera del mapa 400; asesor lista 200 pero crea y borra 403; otra empresa lista vacío y borra lo ajeno 404; gerente borra 204.
- riesgo: `rsc risk` nivel 2 (migración) → panel de tres revisores (correctitud, seguridad, pruebas), una ronda.

## Revisión (ronda 1) — qué se hizo
- Aceptado y corregido: coordenadas muy pequeñas se escribían en notación científica al tocar un lugar guardado (`textoDeCoordenadas`); el candado contra el tope no tenía prueba de orden (ahora sí, y se vio fallar con el mutante); el `select` del listado sin comprobar; dueño sin prueba de pantalla; encabezado de la spec que decía «draft».
- Descartado: validar el formato del `:id` (consulta parametrizada, devuelve 404); probar el rol leyendo el decorador (el 403 real quedó visto en el servidor real).
- Decisión: el nombre del lugar distingue mayúsculas («Oficina» y «oficina» pueden coexistir). Evitarlo pide un índice distinto en la base; queda fuera de este ciclo y se anota para la persona responsable.

## Revisión de cierre (ronda 1)
- Seguridad: sin hallazgos. Correctitud: sin bloqueantes; tres apuntes menores sin cambio (el nombre del diálogo admite 200 pero el lugar 60 y el servidor lo avisa; el esquema mide el nombre antes de recortar; la lista tarda hasta 5 min en reflejar cambios de otra persona si el diálogo ya estaba abierto).
- Pruebas: aceptado el hallazgo principal. Se añadió `backend/test/saved-places.e2e-spec.ts` (8 pruebas con servidor y base reales: guardar, 409 por la restricción única, 400, asesor 403, otra empresa sin ver ni borrar, mismo nombre en otra empresa, tope de 30, borrar). **Límite honesto:** quitando el candado esa prueba sigue pasando en este entorno, así que no demuestra el candado; lo fija la prueba de orden de llamadas del servicio (vista fallar con el mutante). El candado contra altas simultáneas reales queda sin prueba de carga.
- Ronda 2 (solo la prueba nueva): seguridad sin hallazgos; pruebas, nits; correctitud pidió tiempo límite, limpieza segura si falla el arranque, mensaje claro si la base trae más de 28 lugares y comentario honesto (todo aplicado en el commit siguiente, que solo toca esa prueba).
- Pendiente menor sin tocar: probar ADMIN y observador en pantalla, y que el esquema esté conectado a la ruta (el servidor real ya devolvió 400).
