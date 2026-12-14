---
type: feature
title: Pruebas de pantalla que ya fallaban
author: RedzyMaster
branch: fix/pruebas-pantalla
status: in-progress
---
# Pruebas de pantalla que ya fallaban

## Intent
La batería de pantallas fallaba antes de C6, así que no servía de aviso. Arreglarla.

## Scope
Las pruebas que fallaban en los archivos repetidos a 1366 y 390 px, y el fallo real que destaparon en el chat. No incluye los otros tres anchos.

## Checklist
- [x] La sesión de las pruebas se renueva (caducaba a los 15 minutos)
- [x] Pruebas puestas al día con las columnas de filtros y el menú del chat en celular
- [x] El chat se queda en el último mensaje cuando aparecen las franjas, también si aparecen justo al abrirlo
- [ ] Batería completa a los cinco anchos (no ejecutada)

## Evidence
Los once grupos a 1366 y 390 px: 310 aprobadas, 12 saltadas. La prueba del chat falla sin el arreglo; con la primera versión fallaba 2 de 3 veces y con la segunda pasó 12 de 12. `tsc` 0, eslint sin errores.

## Next
La persona responsable revisa y fusiona el PR.
