# Módulo `broadcasts` (preparado; las difusiones son fase 1 según el PDF)

- **Público:** segmentos por etiqueta, etapa, responsable, origen, número y fecha del último mensaje.
- **Exclusiones automáticas:** bajas, sin autorización, conversaciones abiertas con asesor y difusión reciente.
- **Envío:**
  - plantillas aprobadas con variables;
  - prueba A/B;
  - tanda de prueba con pausa automática si suben los bloqueos;
  - reparto según el cupo del portafolio de Meta;
  - reintento diferido ante el error 131049.
- **Horario legal en Colombia** (Ley 2300 de 2023): de lunes a viernes de 7 a. m. a 7 p. m. y los sábados de 8 a. m. a 3 p. m.
- **Respuestas:** entran a la bandeja y las atiende el agente con el contexto de la difusión. El informe incluye costo estimado y real, y las ventas atribuidas.
- Las de marketing se envían por la API de mensajes de marketing de Meta.
