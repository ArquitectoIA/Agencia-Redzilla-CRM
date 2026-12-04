# 2026-12-04 — Plantillas, parte 2 (crear, editar y borrar)

**Qué.** Desde Redzy se crean, editan y borran plantillas de WhatsApp en Meta, con texto, datos variables, pie, botones y un archivo en el encabezado (imagen, video o PDF). Permiso «Puede gestionar plantillas» persona por persona.

**Por qué.** Hasta ahora había que entrar a Meta para todo; la persona responsable pidió dejarlo completo en Ajustes.

**Decisiones.** El archivo se elige una vez y se envía siempre; su copia vive en la base de Redzy (5 MB imagen, 16 MB video o PDF). Borrar quita solo ese idioma. Tras editar queda «En revisión» hasta actualizar. Lo que Redzy no maneja (datos con nombre, enlace variable, carrusel) no se edita aquí para no perderlo.

**Archivos.** Servidor: `template-draft`, `template-structure`, `whatsapp-template-api`, `template-admin.service`, `templates.controller`, migración `20261204160000_plantillas_gestion`. Pantallas: `plantilla-form`, `plantillas-card`, `plantilla-borrador`, selector y burbuja del chat, pestaña Equipo.

**Resultado.** 912 unitarias, 160 de extremo a extremo y navegador en verde; revisión de 3 lentes sin bloqueos. Commits `8ef37bb`, `1411b05`, `d30e878`.

**Siguiente.** Aprobar la migración, PR a `desarrollo`, desplegar y prueba real: crear una plantilla con dato, imagen y botón; esperar aprobación; enviarla; editarla; borrarla.

**Ajuste del mismo día (pedido por la persona responsable).** El archivo del encabezado ya no es único: se elige en cada envío, salvo que en Ajustes se ponga un archivo fijo (opcional; se pone, cambia y quita sin pasar por Meta). Con archivo fijo se puede usar otro solo para un envío. Automatizaciones y recordatorios solo usan plantillas con archivo fijo, y ya no ofrecen las demás. En Ajustes, tocar una plantilla abre su vista previa. Quitar un archivo fijo pide confirmar y avisa de los envíos automáticos que la usan. Resultado: 926 unitarias, 161 de extremo a extremo, navegador 78 de 78; segunda y tercera revisión sin bloqueos. Commits `012a93e`, `8238055`, `c4498f3`. Verificación: `wiki/sdd/verifications/plantillas-gestion-2026-12-04-r2.md`.

**Prueba real (mismo día).** PR 83 fusionada y desplegada en el servidor de desarrollo. Con el número de prueba de Meta se creó, aprobó, envió (con archivo fijo y eligiéndolo al enviar), editó y borró una plantilla con imagen; también se probó una con video. Meta cambió la categoría de Utilidad a Promoción. Sin probar con Meta: PDF y envíos automáticos. Detalle: `wiki/sdd/verifications/plantillas-gestion-2026-12-04-r3.md`.
