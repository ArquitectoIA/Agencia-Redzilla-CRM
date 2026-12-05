---
author: RedzyMaster
branch: fix/bandeja-nombre-sin-membresia
status: in-progress
---

# Bandeja: el nombre de quien escribe sale aunque no esté en la lista del equipo

## Intent
El cambio «sobre cada mensaje enviado sale el nombre de quien lo escribió» (PR 102) ya estaba desplegado y en el servidor en línea no salía. La causa: el nombre se buscaba en la lista del equipo de la cuenta, y la persona que entra como administrador de la plataforma (o de la agencia) **no es miembro** de esa cuenta (`account.guard.ts` le da el rol al entrar, sin crear membresía). Resultado: sin nombre en los mensajes y «Nota interna · Equipo» en las notas.

## Scope
- El servidor pone `senderName` en cada mensaje de una persona, leído de su usuario (no de la lista del equipo): al cargar los mensajes, en las notas y en los avisos en vivo de envío.
- La pantalla usa primero `senderName`; si falta, el nombre de la persona conectada (si es ella) o la lista del equipo, como antes.
- Sin migración y sin cambios en lo que recibe el cliente: es solo pantalla.
- Fuera: mensajes enviados desde el celular (no se guardan en el CRM) y mensajes viejos sin autor guardado.

## Checklist
- [x] Prueba de pantalla que falla antes: autor fuera del equipo con `senderName` → «element(s) not found» (`nombre-del-asesor.spec.ts`)
- [x] Servidor: `senderName` al cargar mensajes, en notas y en los avisos en vivo (`inbox.service.nombre-del-autor.spec.ts`)
- [x] Pantalla: usa `senderName` y, si falta, la persona conectada o la lista del equipo
- [x] Controles: tsc, eslint, oxlint, suite completa del servidor
- [ ] PR con base `desarrollo`; tras fusionar, redeploy en Dokploy y confirmar con tu nombre en el chat

## Evidence
- Antes del arreglo la prueba nueva falló; después pasa en los 5 anchos (1440, 1366, 1024, 390, 360).
- Servidor: 1169 pruebas pasan (3 nuevas); `tsc` y `oxlint` sin errores. Pantalla: `tsc` y `eslint` sin errores.
- API real (base de pruebas): `operador@redzy.app` (administrador de plataforma, 0 membresías, no sale en `/members`) deja una nota y sale con «Operador Redzy» al crearla y al recargar; los mensajes de clientes quedan con `senderName: null`.
- Pruebas vecinas (notas y registro, mensajes ricos) pasan; 3 fallos sueltos eran tiempos de 30 s del modo desarrollo y pasaron al repetirlos.

## No verificado
- En el servidor en línea con tu usuario: se confirma tras fusionar, redeploy y recargar.
- Los avisos en vivo de otra persona fuera del equipo en una pantalla ajena (cubierto por el código, sin prueba de pantalla de dos sesiones).

## Next
Fusionar el PR, hacer Redeploy en Dokploy y comprobar el nombre en el chat de Edwom; después borrar la rama.
