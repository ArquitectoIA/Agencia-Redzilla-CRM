---
author: CCRC-98
branch: fix/pruebas-inestables
status: in-progress
---

# Pruebas del servidor: preferencias de avisos al día y tiempo propio para las pesadas

## Intent
Dos pruebas de punta a punta (A1/A2 de preferencias de avisos) fallaban en `desarrollo` y algunas pruebas unitarias pesadas pasaban a veces del límite de 5 s con la máquina cargada.

## Scope
- `notification-preferences.e2e-spec.ts`: el catálogo ofrece `silencio` (`OFF` por defecto) desde que existe el silencio general; las unitarias ya lo esperaban, la e2e no. Se añade a la comparación exacta y se ajustan los dos títulos.
- Tiempo límite propio: `web-push.client.node.spec.ts` (30 s), `trust-proxy.spec.ts` (20 s, las dos que arrancan Nest) y la generación de la documentación interna en `api-keys.controller.spec.ts` (20 s).
- Solo pruebas: no cambia el código de la aplicación.
- Fuera: la fragilidad de E15 en `public-api.e2e-spec.ts` (ver «No verificado»).

## Checklist
- [x] A1/A2 comparan las claves exactas, con `silencio: 'OFF'`
- [x] Las pruebas pesadas tienen su límite
- [x] `pnpm lint`, `pnpm test`, `pnpm build` y e2e sobre base limpia
- [ ] PR con base `desarrollo` (spec aprobada: [pruebas-inestables](../sdd/specs/pruebas-inestables.md))

## Evidence
- `pnpm lint` sale bien (con avisos que no son errores); `pnpm build` sale bien.
- `pnpm test`: 122 archivos, 1274 pruebas pasan.
- `pnpm test:e2e --no-file-parallelism` sobre una base temporal recién sembrada: 17 archivos, 199 pruebas pasan (con `desarrollo` al día tras las difusiones).

- Segundo revisor (mirada a las pruebas como evidencia): sin fallos graves. Se atendió que el límite de la prueba de web-push no cortaba el proceso hijo. Queda un hueco anterior: ninguna prueba del servidor exige que se pueda encender el silencio general.
- Tras poner la rama al día (solo entraron cambios de pantalla): `pnpm lint`, `pnpm test` (1274) y `pnpm build` pasan; las e2e no se repitieron.

## No verificado
- Sobre la base local de demostración de siempre (medido antes de poner la rama al día) fallaba una: E15 pide los mensajes una vez por cada nota interna con un tope de 30 peticiones por minuto, y esa base acumula 35 notas (respuesta 429).
- Los controles del frontend: no se tocó.

## Next
Subir la rama y abrir la PR con base `desarrollo`. Aparte, hacer que E15 pida una vez por conversación.
