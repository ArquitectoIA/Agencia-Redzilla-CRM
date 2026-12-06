# 2026-12-06 — Difusiones v2, entrega 4: pantallas

**Qué:** interruptor del permiso en Equipo, sección «Difusiones» (menú del computador y «Perfil» en el celular), lista con estado y números en vivo, asistente de cuatro pasos para enviar o programar, y marca «Difusión: nombre» en el chat.

**Por qué:** las entregas 1 a 3 dejaron el servidor listo; sin pantallas nadie podía usarlo.

**Archivos:** `frontend/src/features/broadcasts/`, `frontend/src/features/shell/`, `frontend/src/features/team/`, `frontend/src/features/settings/components/settings-page.tsx`, `frontend/src/features/inbox/components/message-bubble.tsx`, `frontend/src/lib/api/client.ts`, `frontend/e2e/difusiones-*.spec.ts`.

**Resultado:** controles de `frontend/` limpios y pruebas de pantalla de difusiones verdes en cinco anchos. Sin cambios en el servidor.

**Aprendido:**
- La web local apunta el socket al puerto 4000; con dos sesiones a la vez hay que redirigirlo en la prueba (`E2E_API_URL`).
- Una corrida de Playwright de más de 15 minutos caduca el token: se corre un ancho por corrida.
- Las pruebas de pantalla nunca envían: «Enviar ahora» va fingido y la red de seguridad solo deja pasar programadas con prefijo «E2E real » a más de 150 días.
- Un revisor que mueve archivos del backend reinicia la API en caliente y tumba pruebas en curso.

**Siguiente:** entrega 5 (archivo de Excel o CSV, T15–T18) y entrega 6 (cierre y prueba real con Meta).
