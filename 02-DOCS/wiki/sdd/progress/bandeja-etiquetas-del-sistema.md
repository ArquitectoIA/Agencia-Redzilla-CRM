---
type: progress
title: Avance — Etiquetas del sistema en la Bandeja
slug: bandeja-etiquetas-del-sistema
timestamp: 2026-12-10T18:00:00Z
---

# Avance — Etiquetas del sistema

## T001–T004 — servidor y migración
- status: complete
- red: `tags.service.sistema.spec.ts` (7 pruebas) falló con el módulo vacío por las razones correctas; luego verde.
- migración: aplicada a la base de pruebas con un caso previo «Urgente» propio (#123456): quedó adoptada (clave URGENTE, color conservado) y 10 etiquetas del sistema en 2 cuentas, ninguna cuenta con distinto de 5. **No automatizada**: es una comprobación manual contra la base de pruebas.
- risk: tier 2 (migración) — panel de tres revisores.
- review: correctness [] · security [] · tests: 2 should-fix (alta de cuenta sin prueba; criterios de color y de cambio en la columna sin prueba), 1 should-fix sobre la migración sin prueba automática (aceptado: queda como comprobación manual registrada arriba), nits (cuenta en restaurar, limpieza de pruebas).
- fixes ronda 1: prueba del alta de cuenta, prueba de color y de cambio en la columna, `accountId` fijado en la prueba de restaurar, limpieza de la prueba de renombrar. Falla propia hallada por la tanda de pantalla: la sección nueva iba después de «Etiquetas»; la spec la pone antes y «Embudos» debe seguir pegada a «Etiquetas».
- no aceptado: prueba de controlador por HTTP (roles y que `systemKey` se descarte): el esquema de validación ya lo hace y no hay prueba de controladores en el proyecto.

## T005–T009 — pantalla
- status: en verificación (tanda de pantalla en 1366, 1024 y 360).
