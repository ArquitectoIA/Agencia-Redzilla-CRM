# Plan de desarrollo · Fase 1

| | |
|---|---|
| Versión | 1.0 · 1 de diciembre de 2026 |
| Parte de | [PRD.md](PRD.md) |
| Equipo | 5 personas, todas programan |
| Alcance | Fase 1 del PRD. Las fases 2 y 3 se planean al pasar la compuerta |

> **Supuestos.** El estado del producto es el que describen [requisitos-resumen.md](requisitos-resumen.md) y [roadmap.md](roadmap.md); no se comprobó contra el código. Las duraciones son estimaciones para ajustar con el equipo: el PRD no fija fechas.

## 1. La idea central

La fase 1 se mide por una sola cosa: **que toda venta pagada llegue a la atribución con su `person_id`**.

Por eso el plan no reparte pantallas. Primero cierra ese circuito de punta a punta con un cliente piloto, y después completa lo demás.

## 2. Cinco frentes, un responsable cada uno

| Frente | Qué construye | Requisitos del PRD | Módulos |
|---|---|---|---|
| **1. Canales e identidad** | Termina WhatsApp (alta guiada, varios números, plantillas), Instagram y Messenger, y el código puente hacia WhatsApp | CAN, IDN | `channels`, `webhooks`, `identity` |
| **2. Atribución y conversiones** | Píxel por web, códigos de clic, código `WA_`, clasificación con confianza, emisor único hacia Meta, anuncio y costo por anuncio | ATR | `attribution` |
| **3. Pagos y API** | Bre-B por correo del banco, Wompi por evento firmado, rotación y topes; después la API pública | PAG, API | `payments`, `events` |
| **4. CRM y experiencia** | Hoja de vida, origen y pagos en la barra lateral, proceso por etapa, ventas compartidas, PWA con avisos | CRM, REP, MB | `inbox`, `pipeline`, `routing`, `frontend` |
| **5. Difusiones, informes y calidad** | Difusiones con horario legal, informes de la fase 1, y las pruebas automáticas y el despliegue de todos | DIF, INF | `broadcasts`, `analytics` |

El agente de IA (requisitos IA) ya está hecho en su mayor parte. Lo que falta se reparte así: el interruptor por conversación y el historial de versiones van al frente 4; los puntajes y `QualifiedLead` van al frente 2, porque alimentan al emisor.

## 3. Cuatro etapas

| Etapa | Duración estimada | Qué se logra | Cómo se sabe que terminó |
|---|---|---|---|
| **0. Arranque** | 1 semana | Ramas al día, pruebas automáticas corriendo, contrato de eventos acordado y trámites externos iniciados | Cada persona tiene su frente y su primera tarea |
| **1. Cerrar el circuito** | 4 a 5 semanas | Anuncio de Meta → WhatsApp → cobro → pago confirmado → venta reportada a Meta una sola vez | Una venta real del piloto recorre todo el camino sin intervención manual |
| **2. Completar la fase 1** | 5 a 6 semanas | Todo lo demás de la fase 1 | Los casos de uso de la fase 1 funcionan en el piloto |
| **3. Piloto y compuerta** | 3 a 4 semanas | Medir, corregir y decidir | 95 % o más de las ventas vinculadas a su pago |

Total estimado: de 13 a 16 semanas.

### Qué hace cada frente en cada etapa

| Frente | Etapa 1 · Cerrar el circuito | Etapa 2 · Completar |
|---|---|---|
| **1. Canales e identidad** | Termina la entrega A de WhatsApp. Guarda `ctwa_clid` y el anuncio en la oportunidad (IDN-3). Alta guiada con Embedded Signup y varios números (CAN-1, CAN-3, CAN-8) | Instagram y Messenger (CAN-4), código puente (IDN-6), unión declarada (IDN-5), envío a BSUID (IDN-9), formularios (CAN-6) |
| **2. Atribución y conversiones** | Píxel, códigos de clic y código `WA_` (ATR-1 a ATR-3). Emisor único con Meta CAPI y registro de envíos (ATR-8, ATR-9) | Clasificación y modelo (ATR-4, ATR-5), fuentes orgánicas (ATR-6), conciliación (ATR-7), anuncio y costo por anuncio (ATR-10, ATR-11), Google y TikTok offline |
| **3. Pagos y API** | Medios de cobro, tope, margen y rotación (PAG-1 a PAG-5). Wompi completo (PAG-10). Bre-B con un banco (PAG-6 a PAG-8) | Más bancos, cobros iguales, pagos sin cobro y parciales (PAG-9, PAG-11 a PAG-13). API pública (API-1, API-3) |
| **4. CRM y experiencia** | Origen y pagos en la barra lateral (CRM-2). Cobrar desde el chat en tres toques (PAG-14). Ganado y perdido (CRM-8) | Hoja de vida (CRM-11), proceso por etapa y metas (CRM-12), ventas compartidas (REP-9, REP-10), cobertura y escalamiento (REP-4 a REP-6), PWA con avisos (MB-4, MB-5) |
| **5. Difusiones, informes y calidad** | Pruebas de punta a punta del circuito. Entorno de pruebas y despliegue. Bajas y autorización (CRM-10) | Difusiones (DIF-1 a DIF-8). Informes de atribución, pagos y difusiones (INF-2, INF-3). Auditoría (CRM-16) |

## 4. Lo que se inicia el primer día

Son trámites que dependen de terceros y pueden tardar semanas. No esperan al código.

| Trámite | Para qué | Quién lo sigue |
|---|---|---|
| Meta: aprobación como Tech Provider y permisos de la app | Alta de clientes, CAPI y gasto por anuncio | Frente 1 |
| Google Ads: verificación de la marca | Pasar del nivel Explorer al Basic. El PDF avisa que ha tardado más de lo normal | Frente 2 |
| Wompi: cuenta de pruebas | Enlaces de pago y eventos firmados | Frente 3 |
| Bancos: ejemplos reales de correos de aviso de Bre-B del piloto | Plantillas de lectura por banco | Frente 3 |
| Buzón dedicado de pagos con verificación DKIM | Recibir los avisos reenviados | Frente 3 |

## 5. Cómo trabajan cinco personas sin estorbarse

1. **Un dueño por módulo.** Nadie cambia el módulo de otro sin avisarle.
2. **El contrato primero.** El contrato de eventos (sección 8 del PRD) y el `person_id` se acuerdan por escrito en la etapa 0. Cambiarlos después requiere el visto bueno de los frentes que los usan.
3. **Ramas cortas desde `desarrollo`.** Los pull requests van a `desarrollo` y los revisa otra persona del equipo. `main` es producción.
4. **Pruebas en todo lo nuevo**, como pide la constitución del proyecto.
5. **Una revisión semanal** de 30 minutos: qué se terminó, qué está trabado y qué trámite externo avanzó.

## 6. Dependencias entre frentes

- Los frentes 2 y 3 dependen del 1: sin un `person_id` estable, la atribución y los pagos no tienen a qué unirse.
- El frente 4 depende del 2 y del 3 para mostrar origen y pagos. Mientras llegan, trabaja con datos de ejemplo que respeten el contrato.
- Las difusiones (frente 5) dependen de las plantillas y las bajas, y de la atribución para medir sus ventas.

## 7. Riesgos del plan

| Riesgo | Qué se hace |
|---|---|
| El frente 2 es el más grande y el que más diferencia al producto | Si se atrasa, el frente 5 lo apoya y las difusiones esperan |
| Los trámites de Meta o Google tardan más que el código | Se inician en la etapa 0; la etapa 1 puede avanzar con la cuenta de pruebas de Meta |
| Cada banco escribe sus correos distinto | La etapa 1 cubre un solo banco, el del piloto |
| Cinco personas cambian el contrato de eventos a la vez | Regla 2 de la sección 5 |
| El estado real del código difiere del documentado | En la etapa 0 cada dueño revisa su módulo y corrige este plan |

## 8. Decisiones pendientes

1. **El nivel «agencia».** El PRD deja su panel para la fase 2. Si se quiere vender a agencias en la fase 1, se suma al frente 4 y la etapa 2 se alarga.
2. **Poner `desarrollo` al día con `main`** antes de que el equipo abra ramas. Hoy está atrasada.
3. **Quién toma cada frente.**
4. **La segunda compuerta** del PDF, que no se pudo leer (punto 13.1 del PRD).
