---
author: RedzyMaster
branch: feat/d2-registro-deshacer
status: in-progress
---

# D2 · Registro y deshacer de Redzy

## Intención
Cada acción de Redzy queda anotada (fecha, qué hizo, a cuántos afectó, quién la aprobó) y las que se pueden recoger tienen botón «Deshacer». Lo que no se puede recoger (un mensaje que ya salió) se avisa antes de ejecutar.

## Alcance
- Dentro: tabla `RedzyAction` (un solo registro, lo leerán G2 y G1), lista «Lo que hizo Redzy» en el panel, «Deshacer» de etiquetar, mover de etapa, programar un mensaje y crear un seguimiento, aviso inferior en celular, avisos de lo irreversible en la vista previa.
- Fuera: borradores (Redzy no los crea: solo deja la pantalla de difusión llena), pantalla de auditoría (G2), informes (G1).

## Decisiones (2026-12-17, persona responsable)
- Deshace quien aprobó la acción, o el dueño o el administrador de la cuenta.
- Plazo: 7 días desde que se hizo. Pasado el plazo queda en la lista, sin botón.
- Deshacer no pisa cambios posteriores: solo recoge lo que sigue como Redzy lo dejó.
- Pendiente: la migración (tabla nueva `RedzyAction`) necesita aprobación antes de aplicarla.

## Lista
- [ ] Migración `20270104090000_d2_registro_de_redzy`, probada en base limpia.
- [ ] Cada acción ejecutada queda en `RedzyAction` con quién la aprobó y, antes de ejecutar, a quiénes tocó y cómo estaban.
- [ ] Lista de acciones (otra cuenta no entra; el asesor solo ve las suyas).
- [ ] Deshacer etiquetas, etapas (con motivo de pérdida y fecha de cierre), programaciones y seguimientos; respeta cargo, cuenta y plazo.
- [ ] Avisos antes de ejecutar lo que no se recoge.
- [ ] Panel: lista y botón; en celular, aviso inferior de unos segundos.
- [ ] Playwright a 375 y 1366 px; controles de la constitución.

## Evidencia

## Siguiente
Aprobación de la migración.
