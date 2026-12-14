# 2026-12-13 — C3, aviso de primer contacto

**Qué:** el chat distingue «Aún no te ha escrito» de «Ventana cerrada» y deja empezar con una plantilla o con un flujo que sale al momento.

**Por qué:** ficha C3 (módulo M6). La persona eligió «Lanzar ya».

**Archivos:** `backend/src/modules/automations/primer-contacto*`, `automations.engine.ts`, `frontend/src/features/inbox/`, `frontend/e2e/primer-contacto.spec.ts`.

**Resultado:** servidor en verde. Las pruebas de pantalla del chat que fallan, fallan igual en `desarrollo`.

**Aprendido:**
- La batería completa de Playwright (4775 pruebas) no sirve de una sola corrida: el token dura 15 minutos. Se corre por tandas cortas, un ancho cada vez.
- Para saber si un fallo es propio, correr la misma prueba contra `desarrollo` con una base recién sembrada.

**Siguiente:** PR a `desarrollo`. Arreglar aparte las pruebas que ya fallaban. Ficha: [[c3-primer-contacto]].
