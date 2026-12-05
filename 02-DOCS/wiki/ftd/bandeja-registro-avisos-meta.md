---
author: RedzyMaster
branch: feat/bandeja-registro-meta
status: in-progress
---

# Registro de lo que Meta avisa y no llega como mensaje (video pesado)

## Intent
Cuando un cliente manda un video pesado por WhatsApp al número del CRM, el video sale en su WhatsApp pero no aparece en el CRM. No sabemos si Meta no lo entrega, si manda un error aparte que el CRM ignora o si el número no coincide con un canal. Hoy no queda rastro. Este cambio deja anotado en el registro del servidor cada aviso raro de Meta, sin datos personales, para poder ver la causa la próxima vez que pase.

## Scope
- Función pura `avisosDeMeta` que, de lo que manda Meta, saca solo: errores de nivel superior (`value.errors`, que el lector ignoraba), mensajes «no soportados», archivos que llegan sin id, cambios de un número sin canal y avisos de otro tipo (otro campo).
- El controlador del webhook los anota con `logger.warn` antes de procesar. Texto recortado; nunca teléfonos, nombres, ids de mensaje ni de número.
- Fuera: guardar los avisos en la base de datos o mostrarlos en pantalla (paso posterior, necesita migración), nota en el chat del cliente, descargar o arreglar el video, cambiar cómo se procesan los mensajes.

## Checklist
- [x] Prueba escrita primero y vista fallar (6 de 8 en rojo con el esqueleto)
- [x] `avisosDeMeta` + campo `errors` en el tipo + registro en el controlador
- [x] Controles: vitest completo, tsc, oxlint
- [x] Revisión independiente (nivel 1): hallazgo medio aceptado y corregido (un cuerpo con tipos raros hacía lanzar a la función y habría tumbado el webhook: ahora nunca lanza y el controlador la protege con try/catch). Aceptados además: tapar números largos e ids del texto de Meta, tope de 20 avisos por petición, «constructor» ya no cuenta como archivo
- [ ] PR con base `desarrollo`

## Evidence
- `avisos-de-meta.spec.ts` (8 pruebas): 6 fallaron con el esqueleto; ahora pasan. Incluye: mensaje normal sin aviso, error superior con código/título/detalle, unsupported, archivo sin id, número sin canal, otro campo, nunca teléfono/id/nombre en el texto, recorte y cuerpo raro.
- Tras la revisión: 11 pruebas del archivo (3 nuevas en rojo antes del arreglo). Backend completo: 123 archivos, 1287 pruebas pasan. `tsc` y `oxlint` limpios en lo tocado.
- Riesgo: `rsc risk` → nivel 1 (un revisor).

## Next
Revisión, commit y PR con base `desarrollo`. Después de desplegar: la persona manda un video pesado, se mira el registro del servidor (línea «WhatsApp: …») y con eso se decide el paso siguiente (guardar el aviso en la base y mostrarlo en el bloque «Errores recientes»).
