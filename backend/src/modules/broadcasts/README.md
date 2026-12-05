# Módulo `broadcasts`

Difusiones: enviar una plantilla aprobada de WhatsApp a muchos contactos.

- **Qué hace:** plantilla con el origen de cada dato, audiencia por filtros o por archivo, enviar ahora o programar, y un resumen por difusión (destinatarios, enviados, entregados, vistos, fallidos, respondieron).
- **Qué no hace:** no pone horarios, cupos ni pausas. Cada cliente responde por sus envíos y lo confirma con una casilla antes de enviar.
- **Quién queda fuera:** contactos sin teléfono, de baja o bloqueados.
- **Dónde va en la cadena:** al final. Puede usar `identity`, `tags`, `pipeline`, `channels`, `inbox`, `audit` y `users`; ninguno depende de él.
- Requisitos y plan: `02-DOCS/wiki/sdd/specs/difusiones.md` y `02-DOCS/wiki/sdd/plans/difusiones.md`.
