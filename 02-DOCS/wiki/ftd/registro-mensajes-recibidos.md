---
author: RedzyMaster
branch: feat/registro-mensajes-recibidos
status: in-progress
---

# Una línea en el registro por cada mensaje que llega de Meta

## Intent
La PR 125 anota los avisos raros de Meta. Con ella activa, el cliente mandó un video pesado y no salió ninguna línea «WhatsApp: …». Así que no hubo error de Meta, pero seguimos sin saber si Meta mandó el video como un mensaje normal o no mandó nada. Este cambio deja una línea por cada webhook con mensajes: cuántos y de qué tipo (por ejemplo `video×1`), y cuántos pasaron a la cola. Con eso la próxima prueba responde si Meta lo entregó.

## Scope
- Función pura `resumenDelWebhook`: solo tipos y cantidades; limpia el tipo; máximo 10 tipos; devuelve nada si solo hay estados (enviado, entregado, leído) para no hacer ruido; nunca lanza.
- El controlador escribe la línea (`logger.log`) tras encolar: «WhatsApp: Meta mandó N mensaje(s): tipo×n; a la cola: M». Si N > M, el CRM descartó algo.
- Fuera: guardar nada en la base de datos, mostrar en pantalla, descargar o arreglar el video, tocar cómo se procesan los mensajes.

## Checklist
- [x] Prueba escrita primero y vista fallar (4 de 6 en rojo con el esqueleto)
- [x] `resumenDelWebhook` y uso en el controlador
- [x] Controles: vitest completo, tsc, oxlint
- [ ] Revisión independiente (nivel 1)
- [ ] PR con base `desarrollo`

## Evidence
- `resumen-del-webhook.spec.ts` (6 pruebas): 4 fallaron con el esqueleto; ahora pasan. Cubre: video, conteo por tipo, solo estados sin línea, cuerpos raros sin lanzar, nunca teléfono/nombre/id, tipo largo o con símbolos.
- Backend completo: 124 archivos, 1293 pruebas pasan. `tsc` y `oxlint` limpios. En la salida de las pruebas del controlador se ve la línea real: «WhatsApp: Meta mandó 1 mensaje(s): text×1; a la cola: 1».
- Riesgo: `rsc risk` → nivel 1 (un revisor).

## Next
Revisión, commit y PR con base `desarrollo`. Tras desplegar: la persona manda un video pesado y mira Logs del backend, buscando «WhatsApp:». Si sale «video×1; a la cola: 1» y el video no aparece, el fallo está después (guardado o descarga). Si no sale nada, Meta no lo entregó.
