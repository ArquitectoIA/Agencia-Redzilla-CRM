---
type: feature
title: C4 · Tour de bienvenida con Redzy
author: RedzyIAjuanpablo
branch: feat/c4-tour-redzy
status: in-progress
---
# C4 · Tour de bienvenida con Redzy

## Intent
Que Redzy muestre lo principal en pocos pasos: Bandeja, Contactos, Embudo, Redzy y Ayuda. Opcional, con «Saltar» siempre a la vista y «Repetir tour» en Ayuda.

## Scope
- 5 pasos (menos si el cargo no ve una zona, p. ej. el observador no tiene a Redzy). Cada zona lleva `data-tour` en computador y en celular; se usa el anclaje que se ve.
- Celular: la tarjeta sube desde abajo, encima de la barra; Embudo se señala en «Perfil» (ahí vive). Se avanza con botón o deslizando; deslizar hacia abajo salta.
- Decisión de la persona responsable: el paso de Redzy solo lo señala, no abre el panel.
- Migración aprobada: `User.tourVistoAt` (`20270106090000_c4_tour_visto`), endpoint `POST /ayuda/tour/visto` y `tourVisto` en `/auth/me`.
- «Hacer el tour» de la bienvenida activado (`TOUR_DISPONIBLE = true`); «Repetir tour» dentro de Ayuda, que recuerda si ya se hizo.

## Checklist
- [x] Backend: servicio, endpoint, migración y pruebas (otra cuenta no entra)
- [x] Tour, anclajes y «Repetir tour»
- [x] Playwright en los seis anchos (375 y 1366 revisados)
- [ ] PR con base `desarrollo`

## Evidence
Vitest backend 3405 aprobadas · e2e de bienvenida 5 · lint sin errores · build de backend y frontend limpios. Capturas en `c4-tour-capturas/`.
