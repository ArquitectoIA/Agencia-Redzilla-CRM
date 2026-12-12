---
author: RedzyMaster
branch: feat/ia-experiencia-asesor
status: in-progress
---
# Experiencia de la IA para quien atiende (entrenamiento abierto, «Sugerir» rehecho, chats con propuesta marcados)

## Intent
La PR 234 dejó el entrenamiento de la IA técnicamente completo pero invisible: viene apagado, el menú «Agente de IA» solo lo ven dueño, administrador y gerente, y «Sugerir» (que ya existía) se ve mal y pisa lo que la persona ya había escrito. Esta rama junta lo que se nota al probar la app y se abre **una sola PR** al final, con cambio visible (decisión de la persona, 2026-12-11).

## Scope
Dentro:
1. Entrenamiento abierto a todos los cargos de la cuenta (por ahora, mientras se definen los roles). Solo el interruptor y la tarjeta de acierto; llaves e instrucciones siguen reservadas a dueño/administrador. Al encenderlo también se enciende el agente.
2. «Sugerir» rehecho: la propuesta siempre se ve (también con la ventana de 24 h cerrada, donde antes se guardaba sin verse), no pisa lo escrito, «Pedir otra», «Copiar», estado «Pensando…».
3. La lista de la bandeja marca los chats que tienen una propuesta de la IA esperando.

Fuera (otra rama, después): cadena de proveedores de IA con respaldos y llave propia por cuenta, IA revisora, módulos operativos.
Quitado del alcance a propósito: cuenta de demostración con aciertos sembrados. Sembrar un porcentaje de acierto inventado en una cuenta real daría una falsa expectativa; el acierto se llena con respuestas revisadas de verdad.

## Checklist
- [x] T1 Backend: `PUT /ai/training-mode` (OWNER/ADMIN/MANAGER/ADVISOR) enciende/apaga y, al encender, enciende el agente; `GET /ai/training` abierto a todos los cargos y devuelve `trainingMode` y `enabled`.
- [x] T2 Pantalla: menú «Agente de IA» también para el asesor; quien no ve la configuración ve solo la tarjeta «Entrenamiento»; el interruptor guarda al instante; avisa si el agente está apagado.
- [x] T3 «Sugerir» rehecho (panel con el texto, «Usar esta respuesta», «Copiar», «Pedir otra», «Descartar», «Pensando…»; no pisa lo escrito).
- [x] T4 Lista de la bandeja: `GET /ai/suggestions/pending` (un asesor solo ve los suyos) y marca «Propuesta lista» en la fila, en tiempo real.
- [x] T5 Controles: batería completa del backend, build del frontend, `rsc risk`, un revisor (halló un riesgo real; corregido en T6).
- [x] T6 Corrección del revisor: un asesor no puede apagar el entrenamiento si eso deja a la IA respondiendo sola, ni encender el agente que el dueño apagó.

## Evidence
- T1 rojo observado: 4 unitarias y 6 de punta a punta fallan («setTrainingMode is not a function», 404). Verde: ai 63/63; e2e con base real 21/21 (asesor puede, observador 403, otra empresa no toca la nuestra, abrir el interruptor NO abre `GET/PUT /ai/config` al asesor: 403).
- T2: Playwright `ia-entrenamiento.spec.ts` 40/40 en los 5 tamaños. En el celular el menú inferior no trae «Agente de IA» para ningún cargo (ya era así; no se cambia aquí).
- T3 rojo observado: 7 de 8 fallan antes del cambio. Verde: `ia-sugerir.spec.ts` + `ia-propuesta.spec.ts` + `ia-entrenamiento.spec.ts` = 100/100 en los 5 tamaños. Visto a mano en el navegador con servidor real: la propuesta con ventana cerrada se lee entera.
- T4 rojo observado: 2 unitarias + 3 e2e fallan (404). Verde: unitaria 21/21, e2e 24/24 (la gerencia ve todos los marcados, un asesor solo los suyos, lo resuelto o reemplazado no se marca, otra empresa nada, observador 403). Playwright `ia-propuesta-en-lista.spec.ts` 8 pasan + 2 omitidas (celular: la lista queda escondida con un chat abierto). Visto a mano con servidor real: «Propuesta lista · IA: ¡Hola…» en la fila.
- `tsc` del backend: 0 errores en los archivos tocados (los que hay en otros módulos ya existían). `tsc` y `eslint` del frontend limpios (1 aviso previo de `<img>` en `contact-sidebar.tsx`).
- `rsc risk --base origin/desarrollo`: nivel 1, 1 revisor, sin aprobación humana obligatoria.

- Revisor de seguridad (fresco): sin fuga entre cuentas ni salto de permisos; 1 hallazgo real (un asesor apagaba el entrenamiento y la IA pasaba a escribir sola a los clientes) y 1 pregunta (un asesor reencendía el agente apagado por el dueño). Rojo: 3 unitarias + 3 e2e + 1 de pantalla. Verde tras el arreglo: ai 68/68, e2e 27/27, Playwright entrenamiento 60/60 (5 tamaños), tsc y eslint limpios. Decisión: encender lo puede todo cargo que atiende, pero solo dueño/administrador además encienden el agente; apagar es libre salvo que deje a la IA respondiendo sola (solo dueño/administrador).
- Batería completa backend: 203 archivos, 2454 pruebas OK (antes del arreglo; reejecutar). Build frontend OK.

## Next
Reejecutar la batería completa tras el arreglo, abrir la PR con base `desarrollo`.
