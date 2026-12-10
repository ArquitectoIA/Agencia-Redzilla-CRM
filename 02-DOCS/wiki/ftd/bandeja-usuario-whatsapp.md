---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: usuario de WhatsApp en el encabezado del chat

Estado: en curso · Rama: `feat/bandeja-usuario-whatsapp` · Base del PR: `desarrollo` · Carril: FTD (con migración aditiva)

## Intención
Guardar el usuario de WhatsApp (@usuario) que Meta entrega en cada mensaje y enseñarlo como tercera pastilla del encabezado del chat, después de teléfono e ID. Lo pidió la persona responsable al ver el encabezado nuevo (PR #160).

## Qué dice Meta (documentación oficial, leída el 2026-12-09)
- El usuario llega en `contacts[].profile.username`, en cada mensaje entrante, **solo si el cliente adoptó un usuario**. Formato: a-z, 0-9, «.» y «_»; de 3 a 35 caracteres; sin distinguir mayúsculas. Puede cambiar.
- Con usuario, Meta puede **omitir el teléfono** (`wa_id`/`from`): solo lo manda si hubo mensajes en los últimos 30 días o el cliente está en la agenda del negocio. El BSUID (`user_id`) llega siempre.
- Meta despliega los usuarios «gradualmente en 2026»: hoy pocos clientes lo tendrán.

## Decisiones
- El usuario se guarda como identificador `WA_USERNAME` de **solo lectura**: no entra en `resolvePerson`, así que no reconoce, no une personas y no sirve para escribir (`pickRecipient` usa una lista explícita de tipos). Motivo: un usuario puede cambiar o pasar a otra persona.
- Se anota **después** de reconocer a la persona por teléfono o BSUID. Si falla, el mensaje entra igual.
- Cambio de usuario: se retira el anterior. Si el usuario figuraba en otra persona (lo dejó libre), pasa a la nueva.
- Los clientes que ya existen lo recibirán cuando vuelvan a escribir (no hay relleno retroactivo: Meta no lo da por consulta).
- Pastilla morada `@usuario`, copiable con la «@». Solo en chats de WhatsApp.

## Alcance
- Base de datos: valor `WA_USERNAME` en `IdentifierType` (migración aditiva `20261209120000_usuario_de_whatsapp`; no toca filas).
- Servidor: lectura en el adaptador de WhatsApp, `IdentityService.recordUsername`, uso en `inbound.processor`.
- Pantalla: `lib/datos-del-cliente.ts`, `components/datos-del-cliente.tsx`, etiqueta en `contacts/types.ts`.
- Fuera: Instagram/Telegram (otros usuarios), búsqueda por usuario en la bandeja, relleno de clientes existentes.

## Checklist
- [x] Migración aplicada y probada contra la base real de pruebas (`redzy_e2e`): anota, no duplica, cambia, mueve entre personas, sin basura
- [x] Servidor: adaptador, `recordUsername`, procesador (116 pruebas del área pasan)
- [x] Pantalla: tercera pastilla
- [x] Pruebas de pantalla (13) en escritorio 1440; mutantes detectados
- [x] Revisión independiente (dos revisores: seguridad, y corrección/pruebas): nada bloquea; 3 puntos corregidos
- [x] Pruebas en los 5 anchos: encabezado + ficha-y-menu, 119 pasan y 36 se saltan a propósito (casos solo de pantalla ancha); servidor: 1186 pasan en pipeline, channels, identity e inbox
- [ ] PR con base `desarrollo`

## Hallazgos de la revisión y qué se hizo
- **Emparejamiento mensaje↔contacto (los dos revisores):** sin teléfono, `undefined === undefined` daba por buena la ficha de otro cliente del mismo envío, y `recordUsername` le habría movido el usuario a la persona equivocada. → ahora solo coincide si el dato existe en ambos lados y el usuario sale únicamente del contacto emparejado (sin respaldo `contacts[0]`). Pruebas con dos clientes y con ningún contacto coincidente.
- **Tarjeta del embudo** (`pipeline.service.ts`): trae solo los 2 identificadores más nuevos; un usuario más nuevo que el teléfono lo habría desplazado en la respuesta de la API. → se excluye `WA_USERNAME` de esa consulta; prueba nueva.
- **Clave de búsqueda** de `recordUsername` sin prueba (alcance vacío, tipo) → prueba que fija la clave completa.
- **Log:** ya no escribe el mensaje del error (podía traer parámetros de la consulta), solo su nombre.
- **Aceptado, sin cambio:**
  - Tras fusionar dos personas una puede quedar con dos usuarios vigentes: la pastilla enseña el más reciente.
  - La búsqueda de contactos y la exportación ya buscan por «valor contiene», así que ahora también encuentran por @usuario (útil, y no cruza cuentas). La búsqueda de la bandeja es solo por dígitos de teléfono.
  - La API pública expone `WA_USERNAME` en `identifiers` (la documentación se actualiza sola desde el enum). Es dato nuevo en un contrato público: un cliente que valide el enum de forma estricta podría fallar. Va anotado en el PR.
  - Un usuario con formato fuera de la regla de Meta se descarta sin aviso en el log.

## Evidence
- Servidor: `identity.service.usuario.spec.ts`, `inbound.processor.usuario.spec.ts` y el bloque del adaptador. Mutantes que mueren: formato laxo, sin minúsculas, retirar también el nuevo, quitar el `catch` del procesador.
- Pantalla: orden teléfono → ID → usuario, color distinto, copia `@usuario`, sin teléfono sale ID + usuario, no sale en otros canales ni vacío. Mutantes que mueren: usuario en otros canales, copiar sin «@», tipo equivocado.
- Captura real 1440 y 390 px.

## Despliegue
Hay una migración aditiva (solo añade un valor a un tipo). El contenedor del backend ejecuta `prisma migrate deploy` al arrancar (`backend/Dockerfile`), así que no hay paso manual: basta con redesplegar en Dokploy.

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
