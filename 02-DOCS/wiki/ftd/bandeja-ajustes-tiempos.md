---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: «Tiempos de respuesta» en el menú Ajustes

Lane: FTD. Rama: `feat/bandeja-ajustes-tiempos` (sale de `desarrollo`; base del PR: `desarrollo`).

## Intención
La persona responsable preguntó dónde se configura el reloj de «Vencidas» y pidió tenerlo en el menú «Ajustes» de la bandeja, claro y bonito. Antes solo estaba en la página de Ajustes de la cuenta, mezclado con la marca y la meta de ventas.

## Qué cambia
- Cuarta opción en el menú Ajustes: **Tiempos de respuesta**, con los plazos de hoy en el resumen («Nuevos 5 · En curso 15 min»).
- Al abrirla: una frase que dice qué pasa al vencerse (el chat pasa a «Vencidas» y se asigna a otro asesor conectado) y tres tarjetas, cada una con su explicación y un contador con «−», «+» y el número editable:
  - **Clientes nuevos**: minutos (1 a 240).
  - **Conversaciones en curso**: minutos (1 a 1440).
  - **Plazo para resolver**: «Sin plazo» o «Con plazo» y las horas (1 a 720).
- Una línea «Así queda:» que resume lo elegido en palabras, y el botón **Guardar tiempos** (apagado mientras no haya cambios).
- Es el mismo dato de la cuenta que ya existía: guardar aquí o en la página de Ajustes da lo mismo.

## Quién lo ve
Solo propietario y administrador, igual que exige el servidor para cambiar los ajustes de la cuenta. Los demás roles no ven la opción.

## Alcance
`tiempos-de-respuesta.tsx` (nuevo), `menu-configuracion.tsx` y la prueba `tiempos-de-respuesta.spec.ts`. No se toca el servidor ni la página de Ajustes de la cuenta.

## Checklist
- [x] tsc y lint limpios
- [x] Captura real del menú y del panel
- [x] 123 pruebas relacionadas pasan en 1440, 1024 y 390 px
- [ ] PR con base `desarrollo`

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
