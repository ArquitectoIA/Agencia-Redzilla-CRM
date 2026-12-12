---
type: plan
spec: ia-proveedores-en-cadena
branch: feat/ia-proveedores-en-cadena
timestamp: 2026-12-11T00:00:00Z
---
# Plan — IA con proveedores en cadena

## 0. Global constraints (valen para toda tarea)
- Backend NestJS en ESM: imports relativos terminan en `.js`; pruebas con Vitest (`vi.fn()`).
- Las llaves se guardan cifradas con `CryptoService.encrypt` y nunca salen completas: solo `crypto.mask`.
- Todo por cuenta: tomar `accountId` de `TenantContext.current()`, jamás del cuerpo de la petición.
- Rutas de la cadena: `@AccountScoped('OWNER','ADMIN')`. El resto de roles recibe 403.
- La migración es aditiva: no se borran las columnas `primary*`/`fallback*` en esta entrega (se pueden retirar en otra, cuando ya no haya vuelta atrás).
- Comandos de prueba: unitarias `node node_modules/vitest/vitest.mjs run <ruta>`; e2e `--config ./vitest.config.e2e.ts`; base de pruebas `redzy_e2e_embudos` (nunca `redzy`).

## 1. Context & constraints
Spec aprobada: `specs/ia-proveedores-en-cadena.md`. Hoy `AiGatewayService.run` recorre un arreglo fijo de 2 pasos (principal, respaldo) y solo el principal tiene interruptor de pausa. Los conectores ya existen para anthropic, openai, gemini, openrouter y mock. Los de gemini y openrouter no tienen llave de la plataforma: solo la de la cuenta.

## 2. Architecture
```
 Agente / Sugerir ──► AiGatewayService.run ──► cadena de la cuenta (tabla AiProviderStep, 1..5 pasos)
                                                   │  paso i: ¿en pausa? → saltar ; ¿tope diario de llave de plataforma? → saltar
                                                   ▼
                                           proveedor (groq|gemini|openrouter|openai|anthropic|mock)
```
- **Tabla nueva `AiProviderStep`** (accountId, position, provider, model, apiKey cifrada o nula, enabled). Llave nula = usa la llave de la plataforma.
- **Cadena por defecto** (cuenta sin pasos): Groq → Gemini → OpenRouter (modelo gratuito), solo los que tengan llave de plataforma en el servidor. Si no hay ninguna llave de plataforma, queda `mock` (desarrollo) y la pantalla avisa «IA de prueba».
- **Decisión principal**: la pausa se aplica a TODOS los pasos (hoy solo al principal), porque con 3 gratuitos un proveedor agotado debe saltarse rápido.
- **Tope por cuenta** sobre la llave de plataforma: se cuentan llamadas exitosas del día en `AiUsage` con `usesPlatformKey` y se compara contra `AI_PLATFORM_DAILY_CAP` (por defecto 300). Evita que una cuenta agote el límite de todas.
- **Alternativa descartada**: guardar la cadena como JSON en `AiAgentConfig`. Más simple, pero no permite índice por cuenta ni migración limpia de llaves cifradas por paso.

## 3. Interfaces & contracts
- `GET /ai/providers` → `{ chain: [{ id, position, provider, model, free, mayUseData, hasOwnKey, keyMask }], catalog: [{ provider, label, free, mayUseData, models: string[] }], usingTestAi: boolean }`
- `PUT /ai/providers` body `{ chain: [{ id?, provider, model, apiKey?: string | null }] }` (1 a 5 pasos). `apiKey` omitido = conservar; `null` = borrar (usa la de la plataforma); texto = reemplazar. Devuelve igual que el GET.
- `POST /ai/providers/test` body `{ provider, model, apiKey?, stepId? }` → `{ ok: boolean, ms: number, error?: string }` (envía un «responde OK» corto).
- `AiGatewayService.run` mantiene su firma; devuelve además `chainPosition`.
- `AiUsage` gana `usesPlatformKey Boolean @default(false)`.

## 4. Data model & flow
- Migración `ia_proveedores_cadena`: crea `AiProviderStep` y agrega `AiUsage.usesPlatformKey`; copia por cuenta `primary*` → posición 0 y `fallback*` → posición 1 (omitiendo el de `mock`/`mock` repetido si ambos son mock). Las columnas viejas quedan sin uso.
- Flujo: `run` carga los pasos de la cuenta (o los por defecto), filtra los pausados y sobre tope, llama en orden, registra cada intento (éxito o fallo), y si todos fallan lanza `AiUnavailableError` con la lista.

## 5. Testing strategy
| Criterio | Nivel | Qué prueba | Qué finge |
| --- | --- | --- | --- |
| Cuenta nueva usa proveedor real | unitaria del gateway | cadena por defecto filtra por llave de plataforma; sin llaves → mock | proveedores y prisma |
| 3 pasos, fallan 2 | unitaria | responde el tercero; registros de fallo | proveedores |
| Pausa para todos | unitaria | segundo llamado no invoca al pausado | reloj |
| Migración conserva llaves | e2e con base real | cuenta con primary/fallback → 2 pasos mismos modelos y llaves | nada |
| Roles | e2e | asesor/gerente 403; dueño sin llaves completas | nada |
| Aislamiento | e2e | A cambia, B igual | nada |
| Aviso de datos | Playwright | fila gratuita con aviso visible | API |
| Tope por cuenta | unitaria | sobre el tope se salta el paso con llave de plataforma | prisma |

## 6. Sequencing
T1 esquema y migración → T2 gateway en cadena → T3 servicio y rutas → T4 llaves de plataforma y conectores (Groq) → T5 pantalla → T6 controles y revisión.

## 7. Risks
1. **Migración de llaves cifradas** (tier 2): se copian los textos ya cifrados sin descifrar. Mitigación: prueba e2e que verifica que el paso descifra a la llave original.
2. **Límite compartido de la llave de plataforma**: mitigado con tope diario por cuenta; si se agota, el paso se salta y se avisa.
3. **Privacidad de planes gratuitos**: aviso visible; los términos hay que reconfirmarlos en cada panel.
4. **Rollback**: las columnas viejas siguen ahí; volver atrás es desplegar la versión anterior sin tocar la base.

## Tasks
<!-- generated by tasks on 2026-12-11; IDs are stable -->

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Tabla `AiProviderStep`, columna `usesPlatformKey` y migración con copia de llaves | e2e: cuenta con primary/fallback queda con 2 pasos y la llave descifra igual | — | AC4 | 2 |
| T002 |  | Gateway recorre la cadena de la cuenta, pausa en todos los pasos y tope de plataforma | unitarias: 3 pasos, pausa, tope, cadena por defecto | T001 | AC1 AC2 AC3 | 2 |
| T003 |  | Servicio y rutas `GET/PUT /ai/providers` y `POST /ai/providers/test` | e2e: 403 asesor/gerente, sin llaves completas, aislamiento A/B | T001 | AC5 AC6 | 2 |
| T004 |  | Conector Groq y llaves de plataforma en `env` y despliegue | unitaria del conector y `env` con las 3 llaves opcionales | — | AC1 | 1 |
| T005 |  | Pantalla «Proveedores de IA» (lista ordenable, gratuito/de pago, aviso de datos, probar) | Playwright en 5 tamaños | T003 | AC7 | 1 |
| T007 | [P] | Enviar a mano no pausa a la IA si el entrenamiento está encendido | unitaria y e2e: con entrenamiento el chat sigue ATTENDING y sin nota; sin entrenamiento se pausa | — | AC8 | 1 |
| T006 |  | Batería completa, build, `rsc risk`, panel de 3 revisores y evidencia | todo verde y panel registrado | T001–T005, T007 | todos | 2 |

**T001 — Interfaces**
- Produces: `AiProviderStep { id, accountId, position Int, provider String, model String, apiKey String?, enabled Boolean }` con `@@unique([accountId, position])`.

**T002 — Interfaces**
- Consumes: `AiProviderStep` (T001), `AiProvider.call`.
- Produces: `run(ctx, req) → GatewayResult & { chainPosition: number }`; `resolveChain(accountId) → Step[]`.

## Review Workload Forecast
| Dimension | Forecast | Why |
| --- | --- | --- |
| Líneas cambiadas | 900 a 1.300 | gateway, servicio, rutas, migración, pantalla y pruebas |
| Áreas | backend ai, prisma, frontend ai-agent, deploy | |
| Riesgo | máximo nivel 2 (migración y llaves) | 4 tareas nivel 2: panel de 3 revisores y aprobación humana |
| Entrega sugerida | una sola PR (la persona pidió un cambio sustancial) | la PR pasa solo con su aprobación explícita |
