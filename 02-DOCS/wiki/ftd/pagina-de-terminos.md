---
author: CCRC-98
branch: feat/pagina-de-terminos
status: in-progress
---

# Página pública de términos del servicio

## Intent
`/terminos` daba 404. Meta permite poner una dirección con los términos del servicio en la app, y es normal que una plataforma tenga sus condiciones publicadas. Se crea la página, pública y sin sesión, como la de privacidad.

## Scope
Una página nueva `frontend/src/app/terminos/page.tsx` y una prueba e2e. Fuera: cambiar la política de privacidad (la app está en revisión de Meta), enlazar la página desde el ingreso (se cuida el diseño del login) y poner la dirección en la configuración de Meta, que lo hace la persona responsable.

## Checklist
- [x] Página en español con empresa, NIT, domicilio y correo iguales a los de la política de privacidad
- [x] Prueba e2e: abre sin sesión, nombra a la empresa, habla de WhatsApp e IA y enlaza a `/privacidad`
- [x] `tsc`, `eslint` y `next build` en `frontend/` terminan con 0 y `/terminos` sale estática
- [x] La prueba e2e pasa contra el sitio compilado y levantado
- [x] La página se ve bien en escritorio y en celular (sin desborde horizontal)
- [ ] Revisión independiente (nivel 1: un revisor): no hecha; solo una lectura propia contra lo que hace Redzy
- [ ] Rama subida; PR hacia `desarrollo`

## Evidence
- `tsc --noEmit` 0; `eslint` 0 errores (2 avisos previos de `<img>`); `next build` compila y lista `○ /terminos`.
- Web compilada en el puerto 3200: `/terminos` y `/privacidad` responden 200 sin sesión.
- e2e en Edge, escritorio 1440 y celular 360: 2 de 2 pasan (sin base de datos ni API; para esta prueba se usó una configuración temporal sin inicio de sesión, ya borrada).
- Control negativo: contra una dirección que no existe la prueba falla con «Esperado 200, recibido 404».
- Captura en celular a 360 px revisada: se lee sin desplazamiento horizontal (desborde medido: ninguno).
- Dos frases se corrigieron al releer: una agencia sí puede atender a sus empresas, y se quitó la promesa de avisar de cada cambio. La prueba e2e se corrió antes de ese ajuste; no cubre esas frases, y tipos, estilo y compilación se repitieron después.
- No ejecutado: la prueba con la batería normal (pide API y base de demostración), y no hay prueba automática del texto de cada cláusula.

## Lo que esta página no demuestra
Que el texto sea suficiente desde el punto de vista legal: no lo revisó un abogado. No tiene precios, pagos, plazos de soporte ni devoluciones, porque Redzy aún no los define; se agregan cuando existan.

## Next
Que la persona responsable lea el texto (y, si puede, un abogado), y decida si se sube la rama y se abre la PR hacia `desarrollo`.
