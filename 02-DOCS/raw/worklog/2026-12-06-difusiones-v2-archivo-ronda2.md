# Difusiones v2: archivo de contactos, ronda 2 tras la revisión

- Backend: `DELETE /api/broadcasts/imports/:id` (204) descarta una carga sin confirmar; confirmada da 409; auditoría `contact_import.discarded`. Fila de espera: máximo 3 confirmaciones a la vez, 60 s, luego 503 `IMPORT_BUSY`.
- Frontend: Todos + dato de columna explica y bloquea; Siguiente/Atrás/Todos bloqueados mientras se sube; «Quitar archivo» descarta en el servidor; carga perdida al contar o enviar ofrece «Quitar archivo»; el paso de audiencia también exige los datos pendientes.
- Pruebas: mutantes a-g cubiertos en `frontend/e2e/difusiones-archivo.spec.ts`.
- Decisión: una confirmación no es «todo o nada» (los contactos se crean fuera de la transacción); es repetible sin duplicar.
- Aviso: no correr `pnpm build` del backend con el servidor encendido (borra `dist`).
