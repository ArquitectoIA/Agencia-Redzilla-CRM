# 2026-12-04 — Plantillas, parte 2 (crear, editar y borrar)

**Qué.** Desde Redzy se crean, editan y borran plantillas de WhatsApp en Meta, con texto, datos variables, pie, botones y un archivo en el encabezado (imagen, video o PDF). Permiso «Puede gestionar plantillas» persona por persona.

**Por qué.** Hasta ahora había que entrar a Meta para todo; la persona responsable pidió dejarlo completo en Ajustes.

**Decisiones.** El archivo se elige una vez y se envía siempre; su copia vive en la base de Redzy (5 MB imagen, 16 MB video o PDF). Borrar quita solo ese idioma. Tras editar queda «En revisión» hasta actualizar. Lo que Redzy no maneja (datos con nombre, enlace variable, carrusel) no se edita aquí para no perderlo.

**Archivos.** Servidor: `template-draft`, `template-structure`, `whatsapp-template-api`, `template-admin.service`, `templates.controller`, migración `20261204160000_plantillas_gestion`. Pantallas: `plantilla-form`, `plantillas-card`, `plantilla-borrador`, selector y burbuja del chat, pestaña Equipo.

**Resultado.** 912 unitarias, 160 de extremo a extremo y navegador en verde; revisión de 3 lentes sin bloqueos. Commits `8ef37bb`, `1411b05`, `d30e878`.

**Siguiente.** Aprobar la migración, PR a `desarrollo`, desplegar y prueba real: crear una plantilla con dato, imagen y botón; esperar aprobación; enviarla; editarla; borrarla.
