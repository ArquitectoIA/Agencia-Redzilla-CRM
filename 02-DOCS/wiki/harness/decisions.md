# Harness decisions

- Accepted plan `7a210810b92673fb131915bfe0889e656b8244e08ab0a94620be15fb07d948c1`.
- Project kind: software.
- SDD: selected.
- 2026-12-02 · Meta: las pruebas usan una app propia («Redzy CRM»), el número de prueba de Meta y un usuario del sistema separado (`redzy-crm-pruebas`). No se toca el usuario «Redzy» ni los activos de clientes. Detalle: `../ftd/conexion-meta.md`.
- 2026-12-03 · Plantillas de Meta en dos partes: primero traer y enviar; crear, editar y borrar después. Solo propietario o administrador actualiza la lista. Detalle: `../sdd/specs/plantillas-meta.md`.
- 2026-12-04 · Meta: el ID que Redzy necesita en el canal es el de la **cuenta de mensajes**, no el de la cuenta de WhatsApp. Detalle: `../ftd/canal-editar-cuenta.md`.
- 2026-12-04 · Plantillas, parte 2: permiso persona por persona; incluye imagen, video y documento; el estado se ve solo con «Actualizar plantillas». Detalle: `../sdd/specs/plantillas-gestion.md`.
- 2026-12-06 · Difusiones v2, archivo: una carga sin confirmar se puede descartar (DELETE); la confirmación se hace en fila de 3 a la vez y no es «todo o nada», es repetible sin duplicar. Detalle: `../sdd/progress/difusiones.md`.
- 2026-12-06 · Difusiones v2, archivo (cierre): M18 se queda como está; cargas sin confirmar vencen a las 24 h; fila de confirmaciones 3 en total y 2 por cuenta. Detalle: `../sdd/decisions.md` y `../sdd/progress/difusiones.md`.
- 2026-12-13 · Pruebas de pantalla: se corren por tandas (la sesión dura 15 minutos) y un fallo ajeno se confirma contra `desarrollo`. Detalle: `../ftd/c3-primer-contacto.md`.
