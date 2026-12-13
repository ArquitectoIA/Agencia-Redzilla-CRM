---
author: RedzyMaster
branch: feat/c6-whatsapp-asistencia
status: in-progress
---
# C6 · WhatsApp de asistencia

Lane: FTD (cambio de la web, sin servidor ni base de datos). Base del PR: `desarrollo`. Módulo M13.

## Intent
Que nadie quede solo: un botón de ayuda siempre visible abre el WhatsApp del equipo de Redzy con el nombre de la cuenta ya escrito.

## Scope
Entra:
- Botón flotante en toda la app (también en Suscripción y con la cuenta bloqueada); al tocarlo, cuadrito con «Escribir por WhatsApp».
- El mismo enlace dentro de la ventana «Conectar un canal» (una ventana tapa el botón flotante).
- Texto del grupo: cuenta de prueba, «Al pagar tendrás un grupo de soporte dedicado»; cuenta que pagó, enlace del grupo o «Tu grupo estará listo pronto».
- El botón de la pantalla de ingreso usa el mismo número (pedido de la persona responsable).
- El número llega a la web compilada en producción (Dockerfile y docker-compose.prod.yml).
- El botón no tapa la barra del celular, la barra de escribir ni los avisos.

No entra: guardar o editar el enlace del grupo y el número desde el administrador (A7), ni los videos (C5).

## Checklist
- [x] Pruebas de Playwright escritas y vistas fallar por el motivo correcto
- [x] Botón, cuadrito y textos en 1440, 1366, 1024, 390, 375 y 360 px
- [x] Enlace dentro de «Conectar un canal»
- [x] Sin tapar barra inferior, barra de escribir, avisos, respuestas rápidas ni paginación
- [x] El número se incrusta al compilar
- [ ] Controles de la constitución: falta la batería completa de pantallas (ver acta)
- [x] Tres revisores (`rsc risk` nivel 2) y sus arreglos
- [x] Capturas a 375 y 1366 px (`c6-capturas/`)
- [ ] PR con base `desarrollo`

## Evidence
`../sdd/verifications/c6-whatsapp-asistencia-2026-12-13.md`

## Next
La persona responsable revisa el PR, aprueba la spec, define `NEXT_PUBLIC_SOPORTE_WHATSAPP` en Dokploy y hace Redeploy.
