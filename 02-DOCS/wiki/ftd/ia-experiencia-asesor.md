---
author: RedzyMaster
branch: feat/ia-experiencia-asesor
status: in-progress
---
# Experiencia de la IA para quien atiende (entrenamiento abierto, «Sugerir» rehecho, datos de demostración)

## Intent
La PR 234 dejó el entrenamiento de la IA técnicamente completo pero invisible: viene apagado, el menú «Agente de IA» solo lo ven dueño, administrador y gerente, y «Sugerir» (que ya existía) se ve mal y pisa lo que la persona ya había escrito. Esta rama junta lo que se nota al probar la app y se abre **una sola PR** al final, con cambio visible (decisión de la persona, 2026-12-11).

## Scope
Dentro:
1. Entrenamiento abierto a todos los cargos de la cuenta (por ahora, mientras se definen los roles). Solo el interruptor y la tarjeta de acierto; llaves e instrucciones siguen reservadas a dueño/administrador. Al encenderlo también se enciende el agente.
2. «Sugerir» rehecho: no pisa lo escrito, da estado claro y se ve bien.
3. Cuenta de demostración con chats de ejemplo para ver el acierto sin esperar mensajes reales.

Fuera (otra rama, después): cadena de proveedores de IA con respaldos y llave propia por cuenta, IA revisora, módulos operativos.

## Checklist
- [ ] T1 Backend: `PUT /ai/training-mode` (OWNER/ADMIN/MANAGER/ADVISOR) enciende/apaga y, al encender, enciende el agente; `GET /ai/training` abierto a todos los cargos y devuelve `trainingMode` y `enabled`. Prueba: unit + e2e con cargo ADVISOR (puede) y VIEWER (no puede cambiar).
- [ ] T2 Frontend: menú «Agente de IA» visible para todos; quien no puede ver la configuración ve solo la tarjeta «Entrenamiento»; el interruptor guarda al instante. Prueba: Playwright como asesor.
- [ ] T3 «Sugerir» rehecho. Prueba: Playwright (no pisa texto, estados, propuesta visible).
- [ ] T4 Datos de demostración de entrenamiento. Prueba: sembrar y ver la tarjeta con porcentaje.
- [ ] T5 Controles: tests backend, tsc, lint, build, `rsc risk`, un revisor si tier ≥ 1.

## Evidence
(se llena al completar cada tarea)

## Next
T1: escribir primero las pruebas del backend (rojas), luego el código.
