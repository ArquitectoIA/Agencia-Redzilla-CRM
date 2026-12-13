---
author: RedzyMaster
branch: fix/u11-etapas-ficha-celular
status: in-progress
---
# U11 · Etapas en la ficha del celular

## Intent
En celular, la ficha (hoja de vida) pinta todas las etapas con nombre y no caben: los textos se montan.
Debe verse escrita solo la etapa actual, y las demás como círculos numerados.

## Scope
- Dentro: `embudo-contacto.tsx` (con embudo) y `progreso-cliente.tsx` (sin embudo). Se adapta por ancho del contenedor (`@container`), porque la hoja es página y panel.
- Fuera: la ficha del chat (`contact-sidebar.tsx`), el backend y la vista ancha.
- Decidido por la persona (2026-12-13): círculos numerados, no un contador «+N». Como el número no dice el nombre, al mover sale un aviso con la etapa.

## Checklist
- [ ] Prueba a 375 px y 1366 px, vista fallar antes del cambio.
- [ ] Vista angosta: solo el nombre de la etapa actual; botones de 44 px; sin desplazamiento de lado; Perdido y varios embudos contemplados.
- [ ] Controles de la constitución limpios.
- [ ] Capturas a 375 px y 1366 px y PR a `desarrollo`.

## Evidence

## Next
Preparar el entorno de pruebas propio y escribir la prueba.
