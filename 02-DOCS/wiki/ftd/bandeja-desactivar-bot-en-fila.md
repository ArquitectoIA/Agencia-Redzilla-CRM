---
author: RedzyMaster
branch: fix/bandeja-desactivar-bot-en-fila
status: in-progress
---

# Bandeja: el robot verde de la fila también desactiva el bot

## Intent
En la lista de chats, el robot gris (bot apagado) es un botón que enciende el bot en ese chat. El robot verde (bot encendido) es solo un dibujo, así que desde la fila no se puede volver a apagar. La persona pidió que se pueda desactivar con el mismo símbolo.

## Scope
- Con el bot activo, el icono verde pasa a ser un botón: al pulsarlo se desactiva el bot en ese chat (misma acción que ya usa la ficha), sin abrir la conversación.
- Solo para quien ya puede encenderlo (no el observador): el observador sigue viendo el icono sin poder pulsarlo.
- Fuera: el servidor, la ficha, y pedir confirmación antes de apagar.

## Checklist
- [ ] Prueba e2e que falla: pulsar el robot verde manda `enabled: false` y no abre el chat
- [ ] El robot verde es un botón para quien puede cambiarlo; el observador sigue sin botón
- [ ] Prueba existente de etiquetas del icono al día
- [ ] Controles: tsc, eslint, e2e en varios anchos
- [ ] Revisión y PR con base `desarrollo`

## Evidence

## Next
Escribir la prueba que falla.
