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
- [ ] Pruebas de Playwright escritas y vistas fallar por el motivo correcto
- [ ] Botón, cuadrito y textos: pruebas en 1440, 1366, 1024, 390, 375 y 360 px
- [ ] Enlace dentro de «Conectar un canal»
- [ ] Sin tapar barra inferior, barra de escribir ni avisos (medido en las pruebas)
- [ ] El número se incrusta al compilar (compilación con un número falso)
- [ ] Controles de la constitución y revisión según `rsc risk`
- [ ] Capturas a 375 y 1366 px
- [ ] PR con base `desarrollo`

## Evidence

## Next
Escribir las pruebas.
