---
type: constitution
title: Redzilla CRM — Constitution
description: Reglas no negociables del proyecto (Proyecto Pingüino / Redzy). Ratificada por la persona responsable.
tags: [sdd, constitution]
timestamp: 2026-12-01T22:00:00Z
topic: sdd
version: v1.2.0
ratified: 2026-12-01
last_amended: 2026-12-13
---

# Redzilla CRM — Constitution v1.1.0

Meta del proyecto: lanzar Proyecto Pingüino (CRM omnicanal marca blanca con tracking, Redzilla CRM) como producto para clientes. Requisitos: `assets/Proyecto_Pinguino_CRM_omnicanal_final.pdf`; arquitectura: `docs/arquitectura.md`.

## 1. Stack canon

1. La base técnica es: NestJS 12, Prisma 7, PostgreSQL 16, Redis/BullMQ y Socket.IO en `backend/`; Next.js 16 (App Router), React 19, Tailwind 4 y TanStack Query en `frontend/`; TypeScript, zod, pnpm, Vitest (backend) y Playwright (pruebas de la interfaz en `frontend/`). Cambiar cualquiera exige enmendar esta constitución. *Se comprueba:* revisión contra `package.json`.

## 2. Quality bar

2. Todo comportamiento nuevo o corregido trae su prueba automática: Vitest en `backend/` y Playwright en `frontend/`. Antes de cada PR pasan limpios `pnpm lint`, `pnpm test` y `pnpm build` en `backend/`, y `pnpm lint`, `pnpm build` y `pnpm test:e2e` (Playwright) en `frontend/`. *Se comprueba:* los comandos.

## 3. Conventions

3. Las entradas se validan con zod (`@Body({ schema })`); los imports relativos del backend terminan en `.js`; los textos de la interfaz van en español; los commits usan gitmoji. *Se comprueba:* lint y guarda de commits.
4. Un módulo no toca las tablas de otro: usa el servicio que ese módulo exporta, y las dependencias no forman ciclos (`docs/arquitectura.md`). *Se comprueba:* revisión.

## 4. Branching & shipping

5. Cada cambio sale de `desarrollo` en una rama nueva y vuelve a `desarrollo` por pull request. `main` es producción: solo recibe `desarrollo`, cuando la persona responsable lo decide. Los cambios en autenticación, cifrado, pagos, migraciones o verificación de webhooks necesitan aprobación humana (`rsc risk`, nivel 2). *Se comprueba:* guarda de ramas y `rsc risk`.
6. La autoría es de la persona responsable (el usuario de git configurado). Ningún commit ni PR lleva firma o pie de IA. *Se comprueba:* guarda al publicar.

## 5. Security & privacy floor

7. Cada empresa ve solo sus datos: toda tabla de negocio lleva `accountId` y toda consulta lo filtra. Cada endpoint nuevo trae una prueba de que otra cuenta no puede acceder. *Se comprueba:* prueba por endpoint y e2e de aislamiento.
8. La llave de una persona es `person_id`, nunca el teléfono. Se guardan siempre el BSUID y los demás identificadores. *Se comprueba:* pruebas de identidad.
9. Nada entra sin verificar su origen: un webhook sin firma válida se rechaza, y si falta el secreto de firma el sistema no arranca en producción (falla cerrado). *Se comprueba:* prueba que falla con firma mala y pasa con firma buena.
10. Los tokens y llaves se guardan cifrados (AES-256-GCM), nunca se suben a git ni aparecen en registros. *Se comprueba:* escaneo de secretos y revisión.
11. Cada webhook se procesa una sola vez, aunque Meta lo reenvíe (idempotencia por id externo). *Se comprueba:* prueba de reenvío.
12. WhatsApp se usa solo por la API oficial (Cloud API). Se permite la coexistencia oficial de Meta con la app WhatsApp Business del teléfono. Nunca Baileys ni WhatsApp Web. *Se comprueba:* revisión.

## 6. UX / accessibility floor

13. La interfaz cumple contraste AA, áreas táctiles amplias y funciona en móvil. *Se comprueba:* revisión en cada pantalla nueva.

## 7. Performance budgets

14. La respuesta de la interfaz a una acción del usuario se percibe en menos de 400 ms (referencia del PDF). *Se comprueba:* medición en pantallas nuevas.

## 8. Knowledge & decisions

15. Toda decisión importante se anota en `02-DOCS/wiki/sdd/decisions.md` con fecha, opciones y motivo. *Se comprueba:* archivo.

## Definition of Done

Un cambio está terminado cuando:
- [ ] Cumple los criterios de aceptación de su spec y cada uno tiene su prueba.
- [ ] `pnpm lint`, `pnpm test` y `pnpm build` pasan limpios.
- [ ] No viola ninguna regla de esta constitución.
- [ ] Va por PR hacia `desarrollo`, sin firma de IA.
- [ ] Las decisiones tomadas quedaron anotadas.

## Amendment log (append-only)

| Date | Version | Change | Why |
|------|---------|--------|-----|
| 2026-12-01 | draft | Borrador generado por `rsc onboard`. | El piso SDD necesita una constitución. |
| 2026-12-01 | v1.0.0 | Ratificada: 15 reglas y Definition of Done. | La persona responsable las aprobó antes de la primera spec (Entrega A del canal WhatsApp). |
| 2026-12-01 | v1.1.0 | Reglas 1 y 2: las pruebas de la interfaz se hacen con Playwright (`pnpm test:e2e` en `frontend/`). | `analyze` halló que el frontend no tenía herramienta de pruebas; la persona responsable eligió Playwright. MINOR: endurece la regla 2. |
| 2026-12-13 | v1.2.0 | Regla 12: se permite la coexistencia oficial de Meta con la app WhatsApp Business del teléfono; se mantiene la prohibición de Baileys y WhatsApp Web. | La persona responsable lo aprobó al planear la etapa 01: el cliente del plan Básico conserva la app de su teléfono (tarea B2). MINOR: amplía la regla 12 sin salir de la API oficial. |
