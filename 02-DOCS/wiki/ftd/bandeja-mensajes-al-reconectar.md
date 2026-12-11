---
branch: fix/bandeja-mensajes-al-reconectar
status: done
---

# Bandeja: los mensajes perdidos con la conexión caída aparecen al reconectar

## Intent
Con un chat abierto, un mensaje nuevo del cliente no aparecía hasta cambiar de chat. Causa probable (no comprobada en producción): la conexión en vivo se cae y vuelve; los avisos de ese rato se pierden y al reconectar no se volvían a pedir los mensajes.

## Scope
`realtime-bridge.tsx`: al reconectar se piden de nuevo la lista, los contadores y lo último de cada chat abierto. `mensajes.ts`: `mezclarMensajes` agrega los que faltan sin tirar el historial cargado ni los mensajes en envío. Fuera: refrescar al volver a la pestaña; cambiar el servidor.

## Checklist
- [x] Tras cortar la conexión, el mensaje aparece sin cambiar de chat — Evidence: e2e `mensajes-al-reconectar.spec.ts` pasa; sin el arreglo falla.
- [x] Tipos limpios — Evidence: `tsc --noEmit` sin errores.
- [ ] Confirmar en producción que la causa era la conexión caída — NO VERIFICADO.

## Next
PR a `desarrollo`. Si el síntoma sigue en producción, mirar la consola del navegador por desconexiones.
