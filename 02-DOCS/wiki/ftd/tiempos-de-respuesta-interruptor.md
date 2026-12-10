---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Tiempos de respuesta: interruptor y texto de «archivar»

Lane: FTD. Rama: `feat/tiempos-de-respuesta-interruptor` (sale de `desarrollo`; base del PR: `desarrollo`). Sigue a `bandeja-ajustes-tiempos.md`.

## Intención
La persona responsable pidió dos retoques en «Tiempos de respuesta»: (1) el plazo para resolver habla de **archivar**, no de cerrar; (2) poder **activar y desactivar** los tiempos.

## Qué cambia
- Texto: «hasta archivarlo» y «debe archivarse en N horas». Solo palabras: pasado el plazo el chat cuenta como vencido, no se archiva solo.
- Interruptor arriba del panel. Apagado:
  - no arranca ningún reloj en los chats que lleguen (`startSla`);
  - un aviso que ya estaba en cola no reasigna ni avisa ni resta puntos (`checkSla`);
  - «Vencidas» queda vacía y sin número; los chats no traen hora límite de respuesta ni de resolución;
  - el aviso de «SLA vencido» del panel de atención no lista chats.
  Los valores puestos se guardan y vuelven al encender. En la lista de Ajustes se lee «Desactivados».
- Dato nuevo `Account.slaEnabled` (por defecto encendido, así las cuentas actuales no cambian). Migración `20261212120000_tiempos_de_respuesta_interruptor`.

## A saber
- Al volver a encender, los chats que ya llevaban un reloj vencido aparecen en «Vencidas» de inmediato (su cliente sigue esperando).
- Solo propietario y administrador cambian este interruptor, como el resto de ajustes de la cuenta.

## Checklist
- [x] tsc limpio (los errores que quedan están en pruebas viejas de difusiones, ajenas)
- [x] Pruebas del servidor: «Vencidas» vacía, lista sin horas límite, `startSla` y `checkSla` apagados (877 pasan en inbox, routing, analytics y tenancy)
- [x] Pruebas de pantalla: apagar, guardar, «Vencidas» sin chats, volver a encender (173 pasan en 1440, 1024 y 390 px)
- [x] Capturas reales encendido y apagado
- [ ] PR con base `desarrollo`

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
