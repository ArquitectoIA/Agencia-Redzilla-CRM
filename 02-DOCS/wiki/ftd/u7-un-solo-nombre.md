---
author: RedzyMaster
branch: fix/u7-un-solo-nombre
status: in-progress
---
# U7 · Un solo nombre para la IA

## Intent
El asistente se llama «Redzy» en todo el producto. Hoy conviven «Bot», «IA», «Agente» y «Redzy»
(tarea U7 de `producto/etapa-01-tareas.md`, módulo M6 del PRD).

## Scope
Dentro: textos que ve el cliente en la web, notas del sistema, avisos, errores, exportaciones y la
documentación de la API pública. Las agencias con marca propia también ven «Redzy» (decidido por la
persona responsable).

Fuera:
- El nombre que cada cuenta puso a su agente (`AiAgentConfig.name`).
- «Bot» cuando marca un flujo o mensaje automático (autor `SYSTEM`).
- «IA» como tecnología: gasto, proveedores, llaves. «IA incluida» y «Mi propia IA» al elegir motor.
- Panel interno `/admin`, páginas de ingreso y privacidad, instrucciones internas al modelo.
- Notas, tareas y motivos ya guardados: conservan el texto viejo.

## Checklist
- [ ] Backend: notas, motivos, avisos, errores y exportaciones dicen «Redzy» — prueba: Vitest
- [ ] Web: menú, pantalla del asistente, bandeja, contactos, embudo, resumen e informes — prueba: Playwright a 1366 y 375
- [ ] El aviso de tope agotado reconoce la frase nueva y la vieja — prueba: `ia-agotada.spec.ts`
- [ ] Pruebas existentes actualizadas — prueba: corrida de las afectadas
- [ ] Lint, pruebas y build limpios en backend y web
- [ ] Capturas a 375 y 1366 y estándar de celular revisado punto por punto

## Evidence

## Next
Preparar base `redzy_e2e_u7` y Redis /4, escribir las pruebas y verlas fallar.
