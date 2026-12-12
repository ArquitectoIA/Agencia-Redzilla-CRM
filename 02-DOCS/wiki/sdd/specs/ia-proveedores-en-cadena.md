---
type: spec
author: RedzyMaster
branch: feat/ia-proveedores-en-cadena
status: approved (2026-12-11, la persona respondió «si primero los proveedores» a «¿aprobamos primero los proveedores y después lo de aprender?»; con las dos recomendaciones: llave compartida de la plataforma con tope por cuenta + llave propia opcional, y orden Groq → Gemini → OpenRouter)
timestamp: 2026-12-11T00:00:00Z
---
# IA con proveedores en cadena: gratis por defecto, de pago si la cuenta quiere

## Problem & why
Hoy toda cuenta nueva usa un proveedor **de mentira** («mock») que responde con frases enlatadas según palabras clave. Por eso «Sugerir» y el agente se ven pésimos: no hay IA real conectada. Además cada cuenta solo puede tener 1 principal y 1 respaldo. Se venden cuentas: cada una debe poder funcionar con IA real desde el primer día, sin pagar, y subir a una llave de pago cuando quiera.

## Cost of not building it
Cada cuenta nueva ve una IA que no entiende nada y concluye que el producto no sirve. El entrenamiento (PR 234/248) no puede medir acierto real. Cada demo exige configurar a mano llaves.

## The cheapest alternative
Cambiar solo el proveedor por defecto de «mock» a uno gratuito real y dejar 1 principal + 1 respaldo. Resuelve «Sugerir» ya, pero un solo proveedor gratuito se agota (30 a 50 peticiones por minuto o por día según el proveedor) y no permite el segundo respaldo. Se construye esto como primer paso de la misma entrega, no como alternativa.

## Goals
- Toda cuenta nueva trae por defecto una cadena de **3** modelos reales gratuitos: una principal y dos de respaldo, que se prueban en orden hasta que uno responde.
- Cada cuenta puede cambiar el orden, quitar o reemplazar cualquiera por un proveedor de pago con su propia llave.
- La pantalla dice con claridad qué proveedores gratuitos pueden usar los mensajes para mejorar sus productos.
- Un proveedor que falla se pausa unos minutos y la cadena sigue con el siguiente.
- Con el entrenamiento encendido, que una persona envíe un mensaje en un chat NO pausa a la IA (ella no responde sola, solo propone). Con el entrenamiento apagado, enviar a mano sigue pausándola como hoy. Pedido por la persona el 2026-12-11 (ampliación aprobada de palabra).

## Non-goals / out of scope
- Nemotron / NVIDIA como proveedor por defecto: sus términos de prueba dicen «no para producción»; solo se puede agregar después de que la persona lea los términos oficiales.
- IA revisora y módulos operativos (otras entregas).
- Cobro del consumo a la cuenta.
- Un asistente de pantalla que cree las llaves gratuitas por la persona.

## Users & context
Dueño o administrador de una cuenta que vende o atiende por WhatsApp; no es técnico. Quiere que la IA funcione sin entender de proveedores.

## What the user can do
Dueño o administrador de la cuenta: ver la cadena (de 1 a 5 modelos), reordenarla, añadir, cambiar o quitar un proveedor, pegar su llave, probar que responde y ver qué proveedor atendió cada respuesta. Gerente, asesor y observador no ven llaves ni cadena.

## What result they get
Una cuenta recién creada, sin configurar nada, recibe propuestas reales en «Sugerir». En «Agente de IA» hay una sección «Proveedores de IA» con la lista ordenada y una marca «gratuito» o «de pago» en cada uno. Referencia que la persona debe aprobar: la lista ordenada con cuatro filas de ejemplo (3 gratuitas y 1 de pago).

## What it must respect
- Las llaves siguen cifradas y nunca se devuelven completas por la API; solo se muestra que existe una.
- Todo es por cuenta: la cadena, las llaves, el consumo y el tope mensual de una cuenta no afectan a otra.
- El modo entrenamiento y las reglas de la PR 248 (quién enciende y apaga) no cambian.
- Los registros de consumo y el tope mensual de gasto siguen funcionando con la cadena nueva.
- Las cuentas que hoy usan principal y respaldo con llaves propias siguen funcionando igual tras la migración (los dos pasan a ser los dos primeros pasos de la cadena).

## How it proves it
Pruebas automáticas con proveedores simulados por cada criterio de abajo, pruebas de punta a punta con base real, y pantalla verificada en el navegador. La evidencia queda en el documento de la función: salida de pruebas y captura de la pantalla de proveedores.

## Behaviour
- Una llamada recorre la cadena en orden y se detiene en el primer proveedor que responde.
- Un proveedor que falla queda en pausa unos minutos; si todos fallan, se avisa claro y no se queda colgado.
- Una cuenta sin llave propia usa la llave de la plataforma para los gratuitos, con un tope de uso por cuenta para que una sola no agote el límite de todas.
- Cambiar la cadena nunca devuelve llaves guardadas.

## Acceptance criteria
- Given una cuenta nueva, When pide «Sugerir», Then la respuesta viene de un proveedor real (no «mock») y queda registrado cuál.
- Given una cadena de 3 donde el primero y el segundo fallan, When se llama a la IA, Then responde el tercero y el registro marca los fallos.
- Given un proveedor que falló, When se llama otra vez antes de que pase la pausa, Then se salta sin llamarlo.
- Given una cuenta con llaves propias previas, When se aplica la migración, Then sus dos modelos quedan como los dos primeros de la cadena, en el mismo orden y con las mismas llaves.
- Given el entrenamiento encendido y un chat que la IA atendía, When una persona envía un mensaje, Then el chat sigue con la IA activa y no aparece la nota «El bot se pausó». Given el entrenamiento apagado, Then se pausa como hoy.
- Given un asesor o gerente, When pide la cadena, Then recibe 403; Given un dueño, Then recibe la lista sin ninguna llave completa.
- Given una cuenta A y una cuenta B, When A cambia su cadena, Then B no cambia.
- Given un proveedor gratuito que puede usar los datos para mejorar sus productos, Then la pantalla lo muestra con un aviso visible.

## Points to clarify
- **pregunta abierta** — ¿Quién pone las llaves gratuitas por defecto? Recomiendo: la plataforma pone una llave compartida solo para que funcione desde el primer minuto (con tope por cuenta), y cada cuenta puede pegar su propia llave gratuita para tener su propio límite. Una llave compartida por todas las cuentas se agota rápido.
- **pregunta abierta** — Orden por defecto de los 3 gratuitos. Propuesta: Groq → Gemini → OpenRouter (modelo gratuito).
- **suposición tomada** — Máximo 5 pasos por cadena. *Base:* más de eso solo alarga la espera cuando todo falla. *Riesgo:* si alguien quiere más, se sube el tope.
- **suposición tomada** — Los datos de los gratuitos pueden usarse por el proveedor; se avisa en pantalla y el aviso lo ve el dueño. *Base:* términos y comparativas de diciembre 2026; hay que reconfirmar en el panel de cada proveedor.
- **decisión diferida** — Siguiente especificación, «que la IA aprenda de verdad»: ejemplos reales de lo que el equipo envió o corrigió dentro de cada propuesta, lecciones sugeridas que la persona acepta con un clic, y una medida visible de cómo mejora. Referencia de diseño que la persona mostró (video, 2026-12-11): la propuesta como borrador «sin enviar» dentro del chat con cuatro acciones — Descartar, Corregir (se le da una indicación al agente y reescribe), Editar y Enviar. «Corregir» es la señal de aprendizaje más rica. Debe incluir que, con el entrenamiento encendido, enviar a mano **no pausa** a la IA (hoy sí: inbox.service.ts, al enviar, pasa de ATTENDING a PAUSED), porque en entrenamiento la IA no responde sola.
- **decisión diferida** — Cobrar a la cuenta el consumo de pago.
- **área no formulable** — Cómo medir la calidad de cada proveedor con el acierto real del entrenamiento y reordenar solo.
