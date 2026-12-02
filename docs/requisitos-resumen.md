# Requisitos: resumen del PDF y equivalencias con WACRM

Fuente: `assets/Proyecto_Pinguino_CRM_omnicanal_final.pdf` (30 de noviembre de 2026, 85 páginas).

## Qué es

Una plataforma de **marca blanca** que une todos los canales de mensajería en una bandeja con CRM. Mide qué anuncio o activo digital trajo cada venta, incluida una URL orgánica.

Tiene tres niveles:
- el **operador**;
- las **agencias** que la revenden con su marca;
- las **cuentas** de los clientes finales, con su espacio aislado: varias webs, números de WhatsApp, tiendas, llaves Bre-B y cuentas de Wompi.

**Regla de diseño que manda sobre todo:** un `person_id` propio que no dependa del teléfono.

## Módulos y estado en esta versión

| Módulo (PDF) | Estado | Dónde |
|---|---|---|
| Canales: WhatsApp (varios números), chat web | ✅ | `channels`, `webhooks` |
| Canales: Instagram, Messenger, Telegram, TikTok | 🟡 Contrato `ChannelAdapter` listo; adaptador pendiente | `channels/adapters` |
| Bandeja y CRM: barra lateral, resumen, etiquetas automáticas, siguiente acción, embudo, seguimientos | ✅ | `inbox`, `pipeline`, `tasks`, `tags` |
| Agente de IA por cuenta: responde, enruta, etiqueta, precalifica, califica y pasa a asesor | ✅ | `ai` |
| Modelo principal + respaldo; consumo por llamada; tope mensual | ✅ | `ai/ai-gateway.service.ts` |
| Identidad: `person_id`, BSUID, uniones exactas y sugeridas | ✅ | `identity` |
| Reasignación por no responder, puntaje de atención y registro inmutable | ✅ | `routing` |
| Marca blanca: logo, colores, roles y cuentas por cliente | ✅ (color y logo) | `tenancy`, `globals.css` |
| PWA instalable con avisos push y guía de instalación | ✅ Hecho, desplegado y probado en escritorio, Android e iPhone (avisos de conversación asignada y respuesta vencida). Pendiente aparte: MB-5 (cola sin conexión) | `frontend/public/sw.js`, `modules/notifications`, [spec](../02-DOCS/wiki/sdd/specs/avisos-push.md) |
| Informes: inicio, embudo, origen, equipo, agente de IA | ✅ (MVP) | `analytics` |
| API pública + webhooks firmados | 🟡 Webhooks salientes y outbox listos; faltan llaves de API y OAuth | `events` |
| Atribución (Trackly): píxel, `visit_id`, click IDs, confianza | ⏳ Fase siguiente | `modules/attribution/README.md` |
| Emisor de conversiones (CAPI, Google, TikTok) | ⏳ | `modules/attribution` |
| Pagos Bre-B (correo DKIM) y Wompi (evento firmado) | ⏳ | `modules/payments/README.md` |
| E-commerce por GTM | ⏳ | `modules/commerce/README.md` |
| Difusiones por WhatsApp | ⏳ | `modules/broadcasts/README.md` |
| Citas, laboratorio, llamadas | ⏳ Fase 2 | — |

## Equivalencias con WACRM

| WACRM | Redzy |
|---|---|
| Bandeja tipo WhatsApp: API oficial, conversaciones compartidas, no leídos, asignación, notas internas | ✅ Más: vistas con contador, ventana de 24 h, plantillas, «/», estados de entrega |
| Kanban con etapas propias y oportunidades vinculadas al chat | ✅ La oportunidad nace con la conversación |
| Constructor visual: palabras clave, condiciones, esperas y webhooks | ✅ React Flow + motor en cola |
| Roles: propietario, administrador, asesor y observador | ✅ Más gerente |
| Reparto por turnos | ✅ Turno + carga + puntaje de atención + SLA |
| Panel: tiempos de respuesta, volumen diario, valor del embudo | ✅ |
| IA con llave propia de OpenAI o Anthropic, base de conocimiento y paso a asesor | ✅ Más Gemini y OpenRouter, y respaldo automático |
| **No trae:** Messenger, Telegram, TikTok | 🟡 Contrato listo |
| **No trae:** panel central multi-empresa con datos separados | ✅ `tenancy` + panel del operador |
| **No trae:** gasto de IA por empresa, modelo y conversación | ✅ `AiUsage` + `AiModelPrice` + página «Consumo de IA» |

## Decisiones del PDF que el código respeta

- **Solo la Cloud API oficial**: nunca Baileys ni WhatsApp Web.
- **El teléfono es un identificador más.** El BSUID se guarda desde el primer webhook.
- **La IA sugiere y la persona decide** lo que no se puede devolver: las uniones no exactas solo se sugieren.
- **La compra se reporta con el pago, no con la etapa «Ganado».** El evento `opportunity.won` es interno; el reporte a anuncios se hará en el módulo de atribución.
- **Desconectarse no libera las conversaciones.** El tiempo sigue corriendo y, al vencer, la conversación pasa a otro asesor conectado.
- **Tiempo máximo sugerido:** 5 minutos para leads nuevos y 15 para conversaciones en curso.
- **Un solo color de acento**, contraste AA, respuesta visible en menos de 400 ms (actualizaciones optimistas) y estados vacíos que enseñan.
