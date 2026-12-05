---
author: RedzyMaster
branch: feat/bandeja-nombre-del-asesor
status: in-progress
---

# Bandeja: el nombre de quien escribe sale sobre cada mensaje enviado

## Intent
Cuando escribe el agente de IA, la burbuja dice «Agente de IA». Cuando escribe una persona del equipo no dice nada. La persona pidió que sobre cada mensaje enviado por alguien del equipo salga su nombre (solo se ve dentro del CRM, el cliente no lo ve, igual que el rótulo del agente de IA).

## Scope
- Mensajes enviados por una persona del equipo: rótulo con su nombre sobre el texto, mismo tamaño que el de «Agente de IA».
- No cambia nada de lo que recibe el cliente: es solo pantalla, no se manda al servidor ni al canal.
- Fuera: mensajes recibidos, notas internas (ya llevan «Nota interna · nombre»), cambios en el servidor.

## Checklist
- [x] Prueba e2e que falla: el mensaje enviado muestra el nombre de quien lo escribe (`nombre-del-asesor.spec.ts`)
- [x] Burbuja muestra el nombre (y sigue «Agente de IA» para la IA)
- [x] Controles: tsc, eslint, e2e en varios anchos
- [x] Revisión independiente: sin defectos graves; 2 detalles aceptados (la prueba ahora comprueba que al servidor va solo el texto; el rótulo parte nombres largos sin desbordar). Nota: las notas internas dicen «Equipo» si no hay nombre y los mensajes no ponen rótulo; se deja así a propósito.
- [ ] PR con base `desarrollo`

## Evidence
- Prueba nueva: antes del cambio falló porque la burbuja no mostraba el nombre («element(s) not found»); después pasa en 1440, 1366, 1024, 390 y 360.
- `tsc --noEmit` y `eslint` limpios.
- Pruebas relacionadas (mensajes ricos, citar y reaccionar, notas y registro, imágenes, audios, icono del bot, requiere asesor, ficha y menú) en 1440 y 390: 87 pasan, 15 saltadas. Fallan 2 de `envio-sin-duplicados` por una causa vieja y ajena: abre el chat de Carlos, cuya ventana de 24 h ya cerró en los datos de demo, y la caja de texto nunca aparece (falla antes de dibujar burbujas).
- Tras la revisión: prueba nueva, notas y registro y mensajes ricos en los 5 anchos: 40 pasan; `tsc` y `eslint` limpios.
- Riesgo: `rsc risk` → nivel 1 (un revisor).

## Next
PR abierto con base `desarrollo`; la persona lo fusiona y avisa. Después: actualizar `desarrollo` y borrar la rama.
