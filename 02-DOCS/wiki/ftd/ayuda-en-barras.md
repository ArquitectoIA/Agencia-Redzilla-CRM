---
type: feature
title: Ayuda en las barras
author: RedzyMaster
branch: feat/ayuda-en-barras
status: in-progress
---
# Ayuda en las barras

## Intent
El botón flotante de C6 estorbaba la navegación. Pedido de la persona responsable (2026-12-14): «Ayuda» resaltada en la barra de arriba y, en celular, en la barra de abajo.

## Scope
- Computador y tableta: botón en la barra de arriba. Celular: en la barra de abajo, en el lugar de Difusiones; Difusiones (o Embudo) pasa a Perfil.
- Por debajo de 1280 px, Notificaciones, Modo Compacto y Configuración muestran solo el icono; en tableta vertical se esconde el número de la línea.
- Se quita el botón flotante y los márgenes que solo existían para esquivarlo.
- No cambia la ventana de ayuda, el mensaje, ni el botón de la pantalla de ingreso.
- Dentro de una conversación en celular no hay barra de abajo, así que ahí no se ve «Ayuda». Reemplaza el criterio «siempre visible» de la spec de C6.

## Checklist
- [x] Botón en las dos barras, sin botón flotante
- [x] Difusiones en Perfil
- [x] Pruebas en los anchos de la batería
- [ ] PR con base `desarrollo`

## Evidence
`tsc --noEmit` 0 · eslint sin errores · `ayuda-whatsapp`, `difusiones-menu-celular` y `barras-por-defecto`: 74 aprobadas, 25 saltadas y 1 falla por medir durante la animación; corregida y repetida en 1366 y 390 px: 28 aprobadas, 2 saltadas. Capturas en `ayuda-en-barras-capturas/`.

Revisión (un revisor): la barra de arriba no cabía en tableta (llegaba a 979 px en 768 y a 1196 en 1024). La prueba se vio fallar; tras el arreglo, `ayuda-whatsapp`, `barras-por-defecto`, `difusiones-menu-celular` y `humo`: 102 aprobadas, 33 saltadas.

## Next
La persona responsable revisa y fusiona el PR, y hace Redeploy.
