---
author: RedzyMaster
branch: feat/bandeja-enviar-ubicacion
status: in-progress
---

# Enviar una ubicación desde la Bandeja

## Intent
El CRM ya mostraba la ubicación que manda un cliente, pero el equipo no podía enviar la suya. Este cambio agrega el botón «Ubicación» en el clip del compositor: se manda la posición del navegador (con permiso) o un lugar cuyas coordenadas se pegan, con nombre y dirección opcionales. WhatsApp lo muestra con su mapa.

## Scope
- Servidor: un nuevo tipo de envío `LOCATION` (coordenadas válidas, nombre y dirección opcionales), con las mismas reglas del texto (observador no escribe, canal disponible, ventana de 24 h abierta, un mismo envío repetido no se duplica). Se guarda con el mismo formato que las ubicaciones que llegan, para que la burbuja del chat la dibuje igual.
- Canal de WhatsApp: arma el mensaje `location` de Meta.
- Pantalla: opción «Ubicación» en el clip, diálogo con «Usar mi ubicación actual» o coordenadas pegadas (lo que copia Google Maps, su enlace, o con coma decimal), vista «Ver en el mapa», errores claros.
- Fuera (siguiente tanda, con especificación y aprobación): **lugares guardados** («Oficina», «Sucursal»), que necesitan una tabla nueva en la base de datos. Tampoco: ubicación en vivo, buscador de direcciones, mapa dentro del CRM, reenviar ubicaciones, otros canales distintos de WhatsApp.

## Checklist
- [x] Pruebas del servidor escritas primero y vistas fallar (13 en rojo de 21): mensaje de Meta, esquema de validación, reglas de envío y guardado
- [x] Servidor: tipo `LOCATION`, validación, guardado y envío
- [x] Pruebas de reglas puras de la pantalla escritas primero y vistas fallar (10 en rojo de 12)
- [x] Lógica de coordenadas, enlace del mapa y errores del GPS
- [x] Diálogo, botón en el clip y mensaje optimista
- [x] Prueba de pantalla corrida contra la base de pruebas (7 por 5 proyectos = 35 de 35)
- [x] Revisión independiente (nivel 1): aceptados 4 hallazgos (chat web recibía mensaje vacío, GPS tardío rellenaba el diálogo cerrado, regex lento, notación científica en el enlace); descartados 2 (caracteres de control por API, reutilizar clientId al reintentar: igual que el texto)
- [ ] PR con base `desarrollo`

## Evidence
- Servidor: 1468 pruebas pasan (132 archivos); `tsc` sin errores en `src/`.
- Servidor tras la revisión: 1469 pruebas pasan. Frontend: `tsc` y `eslint` limpios (un aviso anterior en `contact-sidebar.tsx`); 15 de 15 reglas puras; 35 de 35 de pantalla. Aparte: `compositor.spec.ts:106` falla por datos de prueba (chat con ventana de 24 h cerrada), no por este cambio.

## Next
PR con base `desarrollo`. Después, la tanda de lugares guardados: especificación aparte, con la tabla nueva y su aprobación.
