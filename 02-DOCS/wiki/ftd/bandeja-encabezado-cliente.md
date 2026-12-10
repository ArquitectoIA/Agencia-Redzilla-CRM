---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: encabezado del chat con los datos del cliente

Estado: en curso · Rama: `feat/bandeja-encabezado-cliente` · Base del PR: `desarrollo` · Carril: FTD

## Intención
La barra de arriba del chat enseña, bajo el nombre del cliente: el canal y, en pastillas de color, su **teléfono** y su **ID**. Antes decía «WhatsApp · nombre de la cuenta · teléfono» en una línea gris.

## Decisiones de la persona
- Orden: nombre arriba; debajo el canal, luego teléfono, luego ID. Mejor «teléfono, ID y usuario» porque no todos tienen usuario.
- Bonito y llamativo: pastillas de color con icono.
- El **usuario** de WhatsApp va en otro PR: hoy no se guarda (el webhook solo trae el nombre del perfil y el ID). Hay que verificar con Meta cómo llega y guardarlo (servidor + base de datos).
- El nombre de la cuenta («WhatsApp Meta Pruebas») pasa al icono del canal, al pasar el mouse. Sigue en la ficha, en «Origen».

## Alcance
- `lib/datos-del-cliente.ts`: qué ID toca por canal (WhatsApp BSUID, Instagram IGSID, Messenger PSID, Telegram, TikTok, chat web), abreviar un ID largo, texto del teléfono para copiar.
- `components/datos-del-cliente.tsx`: las pastillas (teléfono en verde, ID en azul), copiar con un toque, aviso y ✓.
- `chat-panel.tsx`: usa el componente en vez de la línea vieja.
- Pruebas: `e2e/encabezado-del-chat.spec.ts` (nuevo) y dos del encabezado en `e2e/ficha-y-menu.spec.ts`.
- Fuera: el usuario de WhatsApp, y tocar el resto del encabezado (botones de la derecha).

## Checklist
- [x] Pruebas nuevas: orden y color, copiar, lo que no existe no sale, ID de la plataforma correcta, ID corto/largo
- [x] Componente y lógica
- [x] Controles: tsc limpio, eslint 0 errores (1 aviso viejo de `<img>`)
- [x] Pruebas en 5 anchos
- [x] Revisión independiente (un revisor de corrección, nivel 2 solo por los archivos locales de `.claude/`): nada bloquea; 3 puntos a corregir, corregidos
- [ ] PR con base `desarrollo`

## Hallazgos de la revisión y qué se hizo
- Aro de foco recortado por el desplazamiento lateral → relleno con margen negativo en la fila; prueba que mide el espacio.
- Teléfono visto y copiado con reglas distintas → una sola regla («+» y dígitos); un «teléfono» sin dígitos no saca pastilla.
- Nombre accesible no contenía el texto visible; el icono del canal sin rol → `aria-label` empieza por el texto visible; `role="img"`.
- Pruebas añadidas: los 6 canales, límite de 14/15 caracteres del ID, ✓ temporal, portapapeles que falla, teléfono con espacios, ID en blanco, altura del encabezado, foco. Fallos provocados detectados: sin relleno, Telegram con ID mal, límite 15, ✓ que no vuelve.
- Aceptado: en celular la fila de datos mide ~120 px (los botones ocupan el resto): se desliza de lado, sin pista visual.

## Evidence
- `encabezado-del-chat` en los 5 anchos: 25 pasan. Las dos pruebas del encabezado de `ficha-y-menu` pasan en los 5 anchos.
- Fallos provocados a propósito y detectados: copiar el ID abreviado, tomar el ID de otra plataforma, copiar el teléfono sin «+».
- Capturas reales (1440, 1024 y 390 px). El encabezado no crece (64 px). Ver notas.

## Notas
- En 1024 px y en celular, si teléfono + ID no caben, la fila se desliza de lado (el último chip queda cortado). Se decidió así antes que subir la altura del encabezado.
- El ID salió rojo la primera vez (color de marca) y parecía un error: pasó a azul.

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
