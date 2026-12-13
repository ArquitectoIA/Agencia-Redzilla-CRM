# 2026-12-13 — U11: etapas de la ficha en celular

- Rama `fix/u11-etapas-ficha-celular`. Ficha: [u11-etapas-ficha-celular](../../wiki/ftd/u11-etapas-ficha-celular.md).
- Celular: solo se escribe la etapa actual; las demás son círculos numerados de 44 px de zona táctil. Al mover sale un aviso con la etapa.
- Aprendido sobre las pruebas: la sesión dura 15 minutos y Playwright inicia sesión una vez por corrida. Las tandas largas fallan en bloque con `jwt expired`; correr por tandas cortas.
- Aprendido: `BROADCASTS_CLOCK_ENABLED=false` en el entorno hace fallar 4 pruebas de `clock.spec.ts`; correr `vitest` sin esa variable.
- En `desarrollo` ya fallaban 4 pruebas de `embudo.spec.ts` en computador y 3 de archivar chats.
