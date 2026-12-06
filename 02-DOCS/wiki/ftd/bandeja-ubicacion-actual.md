---
author: RedzyMaster
branch: feat/bandeja-ubicacion-actual
status: in-progress
---

# «Mi ubicación» primero y pestañas llamativas en «Enviar ubicación»

## Intent
La persona responsable vio la pantalla en uso y pidió: (1) que las pestañas se vean bien y llamativas; (2) que «compartir mi ubicación actual» vuelva y sea la **primera** opción. Corrige la enmienda de la PR 140, que había quitado el GPS.

## Scope
- Dentro: tres pestañas, «Mi ubicación» (primera y abierta por defecto), «Lugares guardados» y «Lugar nuevo»; la pestaña elegida lleva el color de marca. «Mi ubicación» usa el GPS del navegador, muestra «Encontré tu ubicación» con «Ver en el mapa», nombre opcional y envía; sin permiso o con fallo, lo explica y remite a los otros caminos.
- Fuera: guardar la ubicación actual como lugar guardado; pegar coordenadas (sigue quitado); cualquier cambio del servidor.
- Aparte, no es código: la búsqueda de «Lugar nuevo» dice «no está configurada» porque falta cargar `GOOGLE_MAPS_API_KEY` en Dokploy.

## Checklist
- [x] Pruebas de pantalla: orden y color de pestañas, GPS (enviar, nombre, reabrir limpio, rechazo del servidor, sin permiso). Evidencia: 68 de 68 en escritorio-1366 y movil-360; 33 de 33 en escritorio-1440.
- [x] Regla pura `motivoDeFalloDeGps` (roja sin la función, 6 de 6 con ella).
- [x] Diálogo con tres pestañas; contorno de lo elegido neutro (el rojo parecía un error).
- [x] Revisión visual con capturas en escritorio y celular.
- [x] Revisión de un revisor independiente (nivel 1). Aceptado y corregido con prueba en rojo primero: cambiar de pestaña cancelaba en silencio la búsqueda o el aviso de permiso del GPS; la posición vieja se conservaba al volver; el nombre de «Lugar nuevo» se borraba. Añadidas pruebas de GPS lento y de error 2. Resultado final: 77 de 78 en escritorio-1440 y movil-360; la que cayó (`enviar-lugares`, «elegir un lugar y enviar») falla al cargar la página de prueba (`main` no aparece en 30 s) y pasó 2 de 3 al repetirla.

## Evidence
`tsc` y `eslint` limpios en los archivos tocados. Las pruebas de pantalla se escribieron antes que el cambio pero no se corrieron contra el diálogo anterior: solo la regla pura se vio en rojo.

## Next
Abrir la PR con base `desarrollo` y que la persona la fusione.
