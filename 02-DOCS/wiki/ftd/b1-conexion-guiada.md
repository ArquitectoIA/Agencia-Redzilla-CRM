---
author: RedzyMaster
branch: feat/b1-conexion-guiada
status: ready-for-pr
---

# B1 · Conexión guiada de WhatsApp

## Intención
Que el cliente conecte su número de WhatsApp tocando un botón y siguiendo el asistente oficial de Meta, sin pegar ningún dato, y que al volver vea «Conectado» con su número y su nombre. Redzy deja el número funcionando de verdad (recibe mensajes), no solo guardado.

## Alcance
- Dentro: hoja «Conectar WhatsApp» (Ajustes → Canales) con el tutorial y el WhatsApp de asistencia siempre a la vista; asistente de Meta (SDK, código de un solo uso); `GET` y `POST channels/whatsapp/guiada` (propietario y administrador); cambio del código por el token, registro del número y suscripción de la app a la cuenta de WhatsApp, todo en el servidor; reconectar actualiza la misma fila; número de otra cuenta → 409 sin decir de cuál; número limpio (solo dígitos) y `settings.mode` (`API` o `COEXISTENCE`) para B2, B3 y E4; tutorial de C5 renovado y compartido con «Aprende»; `META_APP_ID` y `META_EMBEDDED_CONFIG_ID` en el compose de producción.
- Fuera: traer el historial y los mensajes enviados desde el teléfono (B2, Diego); el tope de 1 número (A5, ya existe); mover el formulario técnico a «Avanzado» (U3); «Probar mi número» y el código QR (B3).

## Decisiones (persona responsable, 2026-12-17)
- Cada cliente paga a Meta sus mensajes con su propio medio de pago (lo pide el asistente de Meta).
- B1 admite también los números que ya usan la app del teléfono (coexistencia oficial): se marcan, sin esperar a B2.
- Detalle y motivos en `decisions.md` (2026-12-17 · B1).

## Lista
- [x] Cliente de Meta (canje del código, número de la cuenta, registro, suscripción) — Vitest `whatsapp-embedded.spec.ts` (17): secreto fuera de la dirección, token en cada llamada, coexistencia decidida por Meta, PIN estable por número, número ajeno rechazado, errores sin secreto ni token.
- [x] Guardado por cuenta (nuevo, reconexión, número de otra cuenta, carrera por el mismo número, tope del plan, modo, token cifrado) — Vitest `channels.service.guiada.spec.ts` (18): también el orden (se mira de quién es el número y el cupo antes de tocar Meta) y el PIN guardado.
- [x] Endpoints solo para propietario y administrador, cuerpo validado — Vitest `channels.controller.guiada.spec.ts` (3).
- [x] Aislamiento y punta a punta contra la base — e2e `test/channels-guiada.e2e-spec.ts` (7): sin sesión 401, asesor 403, token cifrado y no sale, reconectar = misma fila, otra cuenta 409 sin revelar la dueña, coexistencia sin registro.
- [x] Hoja guiada con un Meta de mentira — Playwright `conectar-whatsapp.spec.ts` (15) a 375 px y 1366 px, incluido el filtro de origen del aviso de Meta.
- [x] Tutorial compartido con «Aprende» — Playwright `ayuda-aprende` (sigue verde).
- [x] Controles: backend `lint` (0 errores), `test` (3181 verdes) y `build`; frontend `lint` (0 errores) y `build`.
- [ ] Probar una vez contra el Meta real (número nuevo y número en coexistencia). Necesita la app aprobada y su configuración del asistente: ver Pendiente en `decisions.md`.

## Estándar de celular (375 px y 1366 px)
- [x] Probado a 375 px y a 1366 px (`conectar-whatsapp.spec.ts`).
- [x] Nada se desplaza de lado (página y hoja miden 0 de desborde); no hay tablas.
- [x] Todo botón o enlace táctil de la hoja mide al menos 44 px (la prueba los mide uno por uno).
- [x] El botón principal queda visible: va pegado abajo y se comprueba tras desplazar el contenido. No hay campos de texto, así que no sale el teclado.
- [x] Sin formulario: no hay campos que pidan teclado.
- [x] La ventana sube desde abajo, a todo el ancho, y se cierra con una «X» de 44 px o deslizando (hoja inferior común, U4).
- [x] No tapa la barra de escribir del chat: se abre desde Ajustes.
- [x] Los textos bajan de línea (`break-words`); no se cortan ni se montan (capturas).
- [x] Contraste AA con los colores del diseño; respuesta visible al instante (el botón muestra «cargando» al tocarlo).
- [x] Si Meta no deja terminar en el celular: aviso claro y «Envíate el enlace» (comparte o copia el enlace a Ajustes → Canales); aviso extra si se abre desde el navegador de Facebook o Instagram.

## Evidencia
- Capturas (375 px y 1366 px): `b1-conexion-guiada-capturas/` — `inicio`, `conectado` y `error`.
- Playwright en 375 y 1366 tras la revisión: 209 verdes (conexión guiada, ayuda y canales); antes, 262 de canales, ajustes, llamadas, plantillas y cuenta bloqueada. Dos intermitentes ya existentes (`ayuda-aprende` a 375 px y `canales` a 1366 px) pasaron al repetirlas. No se corrió la suite completa de Playwright (todos los anchos).
- Una corrida completa del backend falló 1 prueba entre 3165 una vez, con la máquina cargada; la repetición pasó.
- Revisión por panel de 3 revisores (corrección, seguridad, pruebas) el 2026-12-17: sin bloqueantes de seguridad. Corregido: PIN que se perdía si fallaba algo después de registrar (ahora es estable por número y se reutiliza), comprobación de dueño y cupo antes de tocar Meta, coexistencia decidida solo por Meta, número sin número visible rechazado, lista de números con 100 por página, SDK de Meta precargado y oyentes limpiados, y el PIN ya no se borra al editar credenciales. Pruebas añadidas para cada una, con mutantes que las hacen fallar.

## Siguiente
- Revisión humana (toca tokens y verificación de webhooks, reglas 5, 9 y 10) y prueba con el Meta real antes de anunciarlo.
- Configurar `META_APP_ID`, `META_EMBEDDED_CONFIG_ID` y confirmar `NEXT_PUBLIC_SOPORTE_WHATSAPP` en el servidor (ver `deploy/README.md`).
