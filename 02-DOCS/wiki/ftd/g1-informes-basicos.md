---
author: Juan Pablo (sesión 05)
branch: feat/g1-informes-basicos
status: done
---

# G1 · Informes básicos

## Intención
Un solo tablero en Informes: chats atendidos, ventas, dónde se pierde la venta, quién atiende bien y «Lo que hicieron la IA y Redzy». Costos como porcentaje del plan (sin dólares). Periodo: hoy, 7 días, 30 días.

## Alcance
- Backend `analytics`: periodo `today|7d|30d` (hoy = desde la medianoche de la zona de la cuenta), embudo que respeta el periodo, «resueltas sin humano» = chat resuelto donde la IA respondió y nunca un humano, asesor ve solo lo suyo filtrado en el servidor, sin dólares.
- Frontend: tablero único, tarjetas en una columna en celular, «¿Quién atiende bien?» en tarjetas, «Volumen diario» y fuentes plegados debajo; inicio sin dólares.
- Fuera: tareas hechas por Redzy dependen de D2 (no está en `desarrollo`): el bloque queda listo y muestra «Aquí verás lo que Redzy haga por ti». No se crea otro contador.
- Fuera: pesos (no hay tasa de cambio en el código): solo porcentaje.

## Lista
- [x] Periodo con «hoy» en zona de la cuenta — `backend/src/modules/analytics/period.spec.ts`
- [x] Embudo, IA y costos por periodo; asesor filtrado — `analytics.service.spec.ts`
- [x] Otra cuenta no entra — `analytics.service.spec.ts` (toda consulta lleva la cuenta de quien pregunta)
- [x] Tablero único y tarjetas en celular — `frontend/e2e/informes-basicos.spec.ts` a 375 y 1366 px
- [x] Inicio sin dólares — misma prueba (`/inicio`)
- [x] Controles de la constitución limpios

## Evidencia
- Backend: `oxlint` sin errores; `nest build` limpio; `vitest run` 3095 de 3096 (la que falló, `import-reader.spec.ts`, es de tiempos, falló con la máquina cargada y pasa sola: 110/110). Prueba e2e real contra Postgres `broadcasts-silent-chat` (usa `analytics.overview`): 3/3.
- Frontend: `eslint` limpio en lo tocado; `next build` limpio; Playwright `informes-basicos.spec.ts` en `movil-375` y `escritorio-1366`: 13 pasan, 1 se omite a propósito (solo celular). También pasan `admin-celular`, `barras-por-defecto`, `ficha-y-menu` y `difusiones-menu-celular` en esos dos anchos.
- No corrí `ayuda-whatsapp`: necesita `NEXT_PUBLIC_SOPORTE_WHATSAPP` al compilar y mi compilación no la traía. No toca Informes.
- Capturas: `g1-informes-capturas/informes-375.png` e `informes-1366.png`.

## Decisiones
- «Resueltas sin humano»: chat ya resuelto, sin asesor, sin paso a humano, con respuesta de la IA y ninguna de una persona. Antes contaba todo chat sin asesor aunque siguiera abierto.
- Embudo: oportunidades que entraron en el periodo, por la etapa en que están hoy.
- «Hoy» se compara con ayer hasta la misma hora.
- Costo = llamadas de IA del periodo ÷ (tope diario del plan × días). Con llave propia no hay porcentaje.
- El asesor ve Informes con sus propias cifras; no ve el bloque de IA ni Redzy.

## Siguiente
Cuando D2 (registro de Redzy) llegue a `desarrollo`, conectar `redzyBlock()` en `analytics.service.ts` a ese registro.

## Pedido a Edwin (D2)
Campos del registro de acciones de Redzy: cuenta, fecha, tipo de acción, cuántas personas afectó, quién la aprobó, si se deshizo.
