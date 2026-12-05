---
author: RedzyMaster
branch: feat/bandeja-videos-hasta-100mb
status: in-progress
---

# Los videos de clientes se ven en el CRM hasta 100 MB

## Intent
Un cliente mandó un video de 4:10. Meta sí lo entregó (el registro dijo `video×1; a encolar: 1`), pero el chat mostró «El archivo es demasiado grande para mostrarlo aquí». El CRM solo bajaba archivos de hasta 25 MB. La persona quiere que los videos se vean. Se sube el tope a 100 MB, que es lo máximo que Meta entrega a una app.

Hay dos casos distintos y este cambio arregla solo uno:
- **Llega pero no se deja ver** (entre 25 y 100 MB): se arregla aquí.
- **No llega** (más de 100 MB, o un video HD muy pesado): Meta no avisa de nada, así que el CRM no puede saberlo. Con la prueba de un documento de 159 MB mandado como archivo tampoco llegó. No se arregla con código: hay que pedir al cliente un archivo más liviano.

## Scope
- `MAX_ARCHIVO_BYTES` pasa de 25 MB a 100 MB, con el comentario corregido (decía que WhatsApp admite 16 MB, que es lo que se puede enviar, no lo que un cliente puede mandar).
- El tiempo para bajar el archivo entero pasa de 30 s a 120 s: un video grande no cabe en lo que basta para una foto.
- Fuera: bajar el video por trozos o guardarlo en disco, avisar cuando un archivo no llega (no hay señal de Meta), la respuesta rápida «mándalo más liviano», cambiar el cuadro gris del chat.

## Checklist
- [x] Prueba escrita primero y vista fallar (2 en rojo: video de 60 MB, y el tope justo en 100 MB / un byte más)
- [x] Tope a 100 MB y tiempo de descarga a 120 s
- [x] Controles: vitest completo, oxlint, tsc en `src`
- [x] Revisión independiente (nivel 1): aceptado y corregido: el archivo se leía entero antes de comprobar el tope si Meta no declaraba el tamaño; ahora se lee por trozos y se corta al pasar de 100 MB (2 pruebas nuevas, una vista en rojo). Se deja como riesgo conocido, sin tocar: cada vez que se abre el chat se baja el video otra vez y hasta 100 MB viven en memoria por vista; el contenedor no tiene límite de memoria. Solución futura posible: guardar el archivo en disco la primera vez
- [x] PR con base `desarrollo`

## Evidence
- Antes: 2 pruebas nuevas fallaban con «El archivo es demasiado grande» (tope de 25 MB).
- Después de la revisión: la prueba de un cuerpo sin tamaño declarado falló en rojo («Invalid array length» tras 18 s de leer sin parar) y pasa con la lectura por trozos.
- Después: backend completo, 126 archivos y 1404 pruebas pasan. `oxlint` limpio. `tsc` sin errores en `src/`; solo marca `test/broadcasts-schema.e2e-spec.ts` por falta de los tipos de `pg` (no es de este cambio).
- Prueba real de la persona: un documento `.mp4` de 159 MB, mandado como archivo, tampoco llegó al CRM (ninguna línea en el registro). Coincide con el tope de Meta.

## Next
Revisión, commit y PR con base `desarrollo`. Tras desplegar: abrir el video de 4:10 en el chat (el mismo mensaje; el botón «Reintentar» lo vuelve a pedir). Si se ve, está resuelto. Seguimiento posible: respuesta rápida para pedir un archivo más liviano.
