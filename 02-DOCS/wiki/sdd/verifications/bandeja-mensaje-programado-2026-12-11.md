---
type: verification
title: Verificación de cierre — siguiente mensaje programado
timestamp: 2026-12-11T19:00:00Z
slug: bandeja-mensaje-programado
---

# Veredicto: PASA, con una cosa sin probar (Meta real)

| Control | Resultado |
| --- | --- |
| Backend, suite completa (197 archivos, 2 376 pruebas, variables de entorno de pruebas) | verde (antes de las correcciones de la revisión; después: reminders+tasks+inbox 914 verdes) |
| Backend e2e contra base de pruebas (esquema 7 + HTTP 12) | verde |
| Backend `oxlint` y compilación | sin errores |
| Frontend `tsc`, `eslint`, `next build` | sin errores |
| Navegador `siguiente-mensaje.spec.ts` × 5 tamaños | 60 verdes |
| Regresión de navegador (recordatorio, encabezado, plazos, menú, humo, nota de asesor, aviso sin envío) 1440 y 390 | 79 verdes, 3 omitidas, 0 fallos |
| Criterios AC1–AC9 | cada uno con prueba (ver plan §5) |

**No ejecutado / no probado:** envío real por WhatsApp con Meta (las pruebas usan el canal simulado). `compositor.spec.ts` ya fallaba antes: sus datos de demostración tienen la ventana de 24 h cerrada.

**Marcha atrás:** revertir el PR; las dos migraciones solo añaden un valor al enum y una columna con índice (los mensajes ya programados quedarían sin ejecutar; borrarlos antes con `DELETE FROM "ScheduledReminder" WHERE kind='TEXT'`).
