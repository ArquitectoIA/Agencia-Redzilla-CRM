# Harness decisions

- Accepted plan `7a210810b92673fb131915bfe0889e656b8244e08ab0a94620be15fb07d948c1`.
- Project kind: software.
- SDD: selected.
- 2026-12-02 · Meta: las pruebas usan una app propia («Redzy CRM»), el número de prueba de Meta y un usuario del sistema separado (`redzy-crm-pruebas`). No se toca el usuario «Redzy» ni los activos de clientes. Detalle: `../ftd/conexion-meta.md`.
- 2026-12-03 · Plantillas de Meta en dos partes: primero traer y enviar; crear, editar y borrar después. Solo propietario o administrador actualiza la lista. Detalle: `../sdd/specs/plantillas-meta.md`.
