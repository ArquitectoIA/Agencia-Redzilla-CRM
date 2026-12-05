---
author: RedzyMaster
branch: test/envio-sin-duplicados-chat-abierto
status: in-progress
---

# Prueba «envío sin duplicados»: usar un chat que sí deja escribir

## Intent
Las 2 pruebas de `envio-sin-duplicados.spec.ts` fallaban porque abrían el chat de Carlos Andrés Pérez, cuya ventana de 24 h de WhatsApp ya cerró en los datos de demo (envejecen con el tiempo); sin ventana abierta no hay caja de texto y la prueba se cae antes de probar nada.

## Scope
- Solo la prueba: abrir «Visitante web» (chat web, siempre se puede responder; ya lo usa `aviso-sin-envio.spec.ts`).
- Fuera: la aplicación, los datos de demo y otras pruebas.

## Checklist
- [ ] La prueba falla hoy por el motivo conocido (sin caja de texto) y pasa con «Visitante web» en todos los anchos
- [ ] Otras pruebas que escriban en chats de WhatsApp de la demo: revisar si sufren lo mismo
- [ ] Revisión y PR con base `desarrollo`

## Evidence

## Next
Levantar servidores de prueba y correr la prueba.
