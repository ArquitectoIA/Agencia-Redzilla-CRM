---
author: RedzyIAjuanpablo
branch: fix/u10-inicio-cuenta-vacia
status: ready-for-pr
---

# U10 · Inicio de la cuenta vacía

## Intención
Que quien entra a una cuenta incompleta vea primero los «Primeros pasos»: llega directo al Resumen, la lista va arriba de todo y en celular ocupa la primera vista.

## Alcance
- Dentro: entrada al Resumen (ingreso por correo, por Google, cuenta recién creada y la raíz «/») cuando el servidor dice que faltan pasos; lista arriba del saludo; saludo achicado en celular mientras haya lista; sitio reservado mientras la lista carga.
- Fuera: qué cuentas ven la lista (lo decide el servidor, C2: solo dueño o administrador real de una cuenta nueva); el aviso de instalar la app; la barra inferior («Más», tarea aparte); la invitación del equipo, que sigue a la Bandeja.
- Sin cambios de servidor: no hay endpoint ni migración nuevos.

## Decisiones
- Una cuenta incompleta entra directo al Resumen en vez de a la Bandeja, solo dueño y administrador; los demás siguen a la Bandeja (decisión de la persona responsable, 2026-12-18).
- Si el servidor no contesta en 1,5 s, se entra a la Bandeja como siempre.
- Mientras la lista carga se pinta una reserva del mismo tamaño para que la pantalla no salte.

## Lista
- [x] Entrada al Resumen con pasos pendientes (correo, Google, cuenta nueva y raíz) — Playwright `inicio-cuenta-vacia.spec.ts`.
- [x] Lista arriba del saludo en todos los anchos — mismo archivo.
- [x] Celular: saludo achicado y lista en la primera vista, botones de al menos 44 px — mismo archivo, 375 px.
- [x] Reserva mientras carga, sin saltos — mismo archivo.
- [x] Asesor, cuenta completa y servidor caído: sin cambios — mismo archivo.
- [x] `primeros-pasos.spec.ts` y `barras-por-defecto.spec.ts` siguen pasando.

## Evidencia
- Sin cambios de servidor (ni endpoint ni migración): no se tocó `backend/`; sus controles no aplican a este cambio. Solo base propia `redzy_e2e_u10` para sembrar y probar.
- Frontend: `pnpm lint` sin errores (5 avisos que ya estaban), `pnpm build` limpio.
- Playwright de la tarea (`inicio-cuenta-vacia.spec.ts`): 1366 px y 375 px pasan. Vecinos que pasan en esos dos tamaños: `primeros-pasos`, `barras-por-defecto`, `humo`, `bienvenida`, `ayuda-whatsapp`, `ayuda-aprende`, `cuenta-bloqueada`, `sesion-red`, `modo-compacto-al-entrar`, `prueba-de-5-dias`, `informes-basicos`, `redzy`, `ingreso-google`, `ingreso-facebook` y `registro`.
- Pruebas que cambiaron a propósito: `registro`, `ingreso-google` e `ingreso-facebook` esperaban la Bandeja al crear una cuenta nueva; ahora esperan el Resumen.
- No corrí los ~2600 casos restantes de la suite completa ni ningún archivo en los otros cuatro anchos (1440, 1024, 390, 360).
- Panel de 3 revisores (corrección, seguridad, pruebas): seguridad sin hallazgos. Corrección halló que Facebook mandaba a `/inicio` a quien ya tenía cuenta sin preguntar, y una reserva que podía quedarse pegada: corregido (todo ingreso pregunta al servidor; `retry: false`; la reserva usa `isLoading`; la raíz espera como máximo 5 s). Pruebas halló criterios sin prueba que falle (tiempo límite real, ingreso con cuenta completa y con fallo, asesor, salto de la reserva, párrafo del saludo, sin sesión, sin cuentas): agregados. La reserva ahora tiene la forma exacta de la lista.
- Segunda ronda del panel: sin bloqueos. Pendientes menores corregidos después: «Hecho» reserva la altura del botón (la lista no cambia de alto con pasos hechos), la reserva ya no repite los identificadores de la lista real, la respuesta pedida al ingresar se guarda en caché para que el Resumen no vuelva a preguntar, y pruebas nuevas para registro y Google (incompleta, completa y lenta), tope de 5 s de la raíz, límite de 1,5 s por abajo y lista con pasos hechos.
- Tercera ronda del panel: sin bloqueos. Cerrados después: la cuenta activa se anota antes de preguntar; pruebas nuevas para que el Resumen no vuelva a preguntar ni reserve sitio tras ingresar, para la lista fallando (500) en `/inicio`, para que el equipo de la plataforma sin cuentas siga yendo a Empresas (probada con y sin la guardia) y para una renovación de sesión legítima de 1 s en la raíz.
- Capturas: `docs/capturas/u10-inicio-cuenta-vacia/` (375 y 1366 px).

## Siguiente
Revisión y fusión por la persona responsable.
