---
author: RedzyIAjuanpablo
branch: feat/f1-revision-celular
status: in-progress
---
# F1 · Revisión completa en celular

## Intent
Que el recorrido del cliente, del registro al pago, se complete en un celular sin pantallas cortadas
(tarea F1 de `producto/etapa-01-tareas.md`, módulo M16 del PRD). Carril: FTD, un solo frente (web) sin
decisiones cruzadas.

## Scope
Dentro: registro, ingreso, correo por verificar, clave nueva, bienvenida, tour (5 pasos), Resumen de la cuenta nueva,
Canales y la ventana «Conectar WhatsApp», bandeja (lista y chat), Redzy, pago, bloqueo, ayuda y Ajustes.
Se mide a 375 px y a 1366 px.

Fuera (se anota como hallazgo, no se corrige aquí):
- Contactos y el tablero del Embudo: no son parte del recorrido del cliente hasta el pago y otras ventanas
  trabajan el Embudo. Salen en la lista de hallazgos.
- Que el celular de verdad lo revise una persona: lo hace quien aprueba el PR.

## Checklist
- [x] Prueba automática del recorrido a 375 y 1366 px — `frontend/e2e/recorrido-celular.spec.ts` (17 pantallas)
- [x] Medidor reutilizable — `frontend/e2e/auditoria-celular.ts`: mide documento y `main`, lo que sale de pantalla,
      toques de menos de 44 px, lo tapado (con la página al fondo) y el texto cortado
- [x] Lista de hallazgos con captura — abajo
- [x] Cortes, montajes y botones tapados corregidos — abajo
- [ ] Revisión en un celular de verdad — la hace la persona responsable (ver «Next»)
- [x] Controles de la constitución del frontend limpios — ver Evidence

## Hallazgos (a 375 px, antes de corregir) y cómo quedaron
Capturas «antes» y «después» en `02-DOCS/raw/capturas/f1/` (`antes-*-375.png`, `despues-375-*.png`, `despues-escritorio-1366-*.png`).

| Pantalla | Hallazgo | Arreglo |
| --- | --- | --- |
| Todo el producto | Botones chicos (`sm`, de ícono) medían 28–32 px y los medianos 40 px | `Button`: zona de toque de 44 px en celular sin mover el diseño; medianos a 44 px |
| Todo el producto | Campos de texto y listas de 40 px | `Input` y `Select` a 44 px en celular |
| Todo el producto | Interruptores de pestañas (`Segmented`) de 28 px | 44 px en celular |
| Ingreso | «Mostrar contraseña» de 32 px | Zona de toque de 44 px |
| Resumen | La tarjeta «Requiere su atención» y «Meta del mes» medían 389 px en una pantalla de 375: **se cortaban por la derecha** (la cuadrícula de una columna no tenía tope) | `grid-cols-1` en las tres cuadrículas del Resumen |
| Resumen | Etapas del embudo de 34 px | Alto de 44 px en celular |
| Bandeja | Pastillas de filtro de 32 px, botón «Etiquetas» de 32 px y el interruptor de Redzy en cada chat de 24 px | 44 px en celular |
| Ajustes · Canales | Botones «Ver plantilla» de 24 px; selector de color de 40 px | 44 px en celular |
| Registro, verificar, clave nueva, bienvenida, tour, pago, bloqueo, ayuda, conexión (ventana), Redzy | Sin hallazgos | — |
| Contactos (fuera de alcance) | Casillas de 16 px, chips de estado de 28 px, filtros de 40 px | Para otra tarea |
| Embudo (fuera de alcance) | Botones de columna y tarjeta de 24–36 px, casillas de 17 px | Para otra tarea (el Embudo lo trabajan otras ventanas) |

Dos reglas del medidor, decididas aquí:
- Un enlace dentro de una frase (por ejemplo el correo en «Términos») no necesita 44 px (WCAG 2.5.8): el texto que lo rodea
  no se parte. Los enlaces sueltos sí.
- El panel «Demo» del ingreso (solo se ve fuera de producción) queda fuera de la medida.

## Evidence
Entorno propio: base `redzy_e2e_f1`, Redis `/12` (el `/6` lo usa otra ventana), API 4206, web 3206.
- `recorrido-celular.spec.ts`: 17 de 17 a 375 px y 17 de 17 a 1366 px.
- Pruebas ya existentes de lo que toca el cambio (registro, Resumen, primeros pasos, barra de abajo, bienvenida, tour, bloqueo, cobro, ayuda, conexión, Redzy, filtros y filas de la bandeja, Canales, plantillas), a 375 y 1366 px: 444 pasan; las 6 que fallaron la primera vez eran del entorno (web sin el número de asistencia falso) y pasan al repetirlas bien (58 de 58).
- No ejecutado: la batería completa de Playwright (2.832 pruebas, seis anchos); backend sin cambios, no se corrió Vitest.
- Frontend: `pnpm lint` (0 errores, 5 avisos que ya estaban), `tsc` y `pnpm build` sin errores.

## Estándar de celular
Ver el texto del PR (punto por punto).

## Next
Revisar en un celular de verdad las pantallas listadas y fusionar el PR hacia `desarrollo`.
