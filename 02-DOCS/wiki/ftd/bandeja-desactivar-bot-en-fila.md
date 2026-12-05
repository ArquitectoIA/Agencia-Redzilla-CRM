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
- [x] Prueba e2e que falla: pulsar el robot verde manda `enabled: false` y no abre el chat (falló porque no era un botón)
- [x] El robot verde es un botón para quien puede cambiarlo; el observador sigue sin botón
- [x] Prueba existente de etiquetas del icono al día
- [x] Controles: tsc, eslint, e2e en varios anchos
- [x] Revisión independiente: sin defectos graves; aceptado: avisar si el servidor falla al encender o apagar (antes no avisaba)
- [ ] PR con base `desarrollo`

## Evidence
- `densidad-e-icono-bot.spec.ts`: 60 pruebas pasan en 1440, 1366, 1024, 390 y 360 (incluye robot verde que apaga, aviso de error del servidor y observador sin botón). `tsc` y `eslint` limpios.
- Relacionadas (fila, menú de fila, requiere asesor, silenciar y favoritos) en 1440 y 390: 53 pasan, 3 saltadas.
- Riesgo: `rsc risk` → nivel 1 (un revisor).
- Conocido y aceptado: al tocar el icono se evita abrir el chat (igual que el de encender, que ya existía); el blanco táctil es de 24 px como el resto de iconos de la fila.

## Next
PR abierto con base `desarrollo`; la persona lo fusiona y avisa. Después: actualizar `desarrollo` y borrar la rama.
