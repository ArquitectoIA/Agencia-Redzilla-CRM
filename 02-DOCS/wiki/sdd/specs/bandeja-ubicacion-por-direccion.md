---
type: spec
title: Spec — Enviar ubicación escribiendo dirección y ciudad
description: QUÉ y POR QUÉ de rehacer «Enviar ubicación» en dos caminos claros (lugar guardado, o lugar nuevo por dirección y ciudad con coordenadas calculadas por Google Maps), sin pedir coordenadas a quien atiende.
tags: [sdd, spec, bandeja, ubicacion, google-maps]
timestamp: 2026-12-06T01:30:00Z
topic: sdd
slug: bandeja-ubicacion-por-direccion
status: approved
branch: feat/bandeja-ubicacion-por-direccion
---

# Spec — Enviar ubicación escribiendo dirección y ciudad

> Slug: `bandeja-ubicacion-por-direccion` · Status: approved (la persona responsable la aprobó en el chat el 2026-12-06) · Created: 2026-12-06
> Inherits: [constitution](../constitution.md) · Rehace la pantalla de [bandeja-enviar-ubicacion](../../ftd/bandeja-enviar-ubicacion.md) y usa los [lugares guardados](./bandeja-lugares-guardados.md) (PR 136).

## Problem & why
El diálogo actual de «Enviar ubicación» pide coordenadas («4.6533, -74.0836»). Quien atiende no las tiene ni sabe qué son: en la captura de la persona responsable alguien escribió «46533, -740836» y el diálogo no lo entendió. Además mezcla en una sola pantalla dos cosas distintas: mandar un lugar que el equipo ya guardó, y armar un lugar nuevo. Lo que la gente sabe es la dirección y la ciudad.

## Cost of not building it
Cada ubicación nueva exige salir a Google Maps, copiar coordenadas y pegarlas bien, o no se manda. Pocos lo logran, así que se manda texto con la dirección y el cliente no recibe el mapa. El costo es de tiempo y de ubicaciones que no se envían o se envían mal (un punto equivocado cuesta una visita perdida).

## The cheapest alternative
Pegar en el chat el enlace de Google Maps del lugar (ya sirve hoy como texto) o dejar solo los lugares guardados y que alguien con permiso cargue los nuevos una vez. No sirve del todo: el enlace llega como texto y no como ubicación de WhatsApp, y cargar cada lugar nuevo con coordenadas vuelve al mismo problema. Se acepta el costo de un servicio externo con llave y un gasto por búsqueda. Si la persona responsable prefiere no depender de Google, esta spec no se construye.

## Goals
- Dos caminos claros, uno al lado del otro: **Lugares guardados** (tocar y enviar) y **Lugar nuevo** (dirección y ciudad).
- En «Lugar nuevo», escribir dirección y ciudad y obtener el punto del mapa sin ver nunca una coordenada.
- Ver el resultado en el mapa antes de enviar, para no mandar un punto equivocado.
- Enviar el lugar nuevo, y, quien tiene permiso, guardarlo con nombre para toda la cuenta.

## Non-goals / out of scope
- Autocompletar la dirección mientras se escribe, ni mapa embebido dentro del CRM (se abre el mapa en otra pestaña).
- Pegar coordenadas o enlaces a mano: se quita del diálogo (decisión de la persona responsable).
- Países distintos de Colombia, o elegir el país por cuenta.
- Editar o renombrar lugares guardados; ubicación en vivo; otros canales distintos de WhatsApp.
- Guardar el historial de direcciones buscadas.
- «Usar mi ubicación actual» (GPS del navegador): sale del diálogo. Quien atiende casi nunca está en el lugar que hay que enviar. *Enmienda tomada al implementar, para revisar:* la spec aprobada no la mencionaba y el diálogo de dos caminos no la necesita.

## Users & context
Asesores, gerentes y administradores que atienden la Bandeja, en computador y celular. Los observadores no envían ubicaciones. Las direcciones son colombianas («Calle 9 # 22-57, Bogotá»).

## What the user can do
- Cualquiera que pueda escribir en un chat: abrir «Enviar ubicación», elegir un lugar guardado y enviarlo; o escribir dirección y ciudad de un lugar nuevo, buscarlo, ver el resultado en el mapa, elegir entre las coincidencias y enviarlo.
- Dueño, administrador y gerente: además, guardar el lugar nuevo con un nombre.

## What result they get
El diálogo muestra arriba dos opciones lado a lado, «Lugares guardados» y «Lugar nuevo». En «Lugar nuevo» hay dos campos (dirección y ciudad), un botón «Buscar en el mapa» y, al encontrar, una tarjeta con la dirección que entendió el mapa, un enlace «Ver en el mapa» y el botón «Enviar ubicación». Si solo encontró la ciudad o el barrio y no la dirección exacta, lo dice con un aviso antes de enviar. Referencia que aprueba la persona responsable: la pantalla en la PR con las dos opciones y una búsqueda real (captura), no una descripción.

## What it must respect
- Las coordenadas nunca se muestran ni se piden: solo existen detrás.
- El envío sigue por el camino actual de ubicaciones (ventana de 24 h, permiso de escribir, no duplicar un envío repetido).
- Los lugares guardados (PR 136) siguen siendo de toda la cuenta: crean y borran dueño, administrador y gerente; los demás los usan.
- La llave de Google es un secreto: vive solo en el servidor (variable de entorno), nunca en el navegador ni en el repositorio. Sin llave configurada, «Lugar nuevo» lo dice con claridad y los lugares guardados siguen funcionando.
- Al servicio de Google viaja solo la dirección y la ciudad escritas: ningún dato de la persona ni de la conversación. La política de privacidad pública (`/privacidad`) lista los proveedores externos y debe nombrar al proveedor de mapas.
- Costo bajo control: las búsquedas se limitan por cuenta (ver «Points to clarify») para que un error o abuso no genere un gasto grande.
- Cambio con un secreto nuevo y una ruta nueva: nivel 2 en `rsc risk`. Pide revisión humana (REVIEW.md) y esta especificación aprobada antes del push.

## How it proves it
Pruebas del servidor con Google simulado (nunca llama a Google de verdad en pruebas): arma la consulta con país Colombia, devuelve hasta tres coincidencias con su precisión, avisa si es aproximada, maneja «sin resultados», error o falta de llave, y respeta el límite por cuenta. Pruebas de pantalla (5 tamaños) con el servidor simulado: las dos opciones, buscar, elegir una coincidencia, ver el aviso de aproximada, enviar, y guardar solo para quien puede. Una comprobación manual con la llave real, con 3 direcciones conocidas de Bogotá y Medellín, cuyo resultado queda registrado en la PR con captura. Evidencia en el documento de avance.

## Behaviour
- Principal (lugar nuevo): la persona escribe «Calle 9 # 22-57» y «Bogotá», toca «Buscar en el mapa», ve la dirección que entendió Google y el enlace al mapa, toca «Enviar ubicación»; el cliente recibe la ubicación de WhatsApp.
- Varias coincidencias: se listan hasta tres y la persona elige una; si hay una sola, queda elegida.
- Aproximada: si Google solo ubica la ciudad, el barrio o una calle sin número, aparece «Solo encontré la zona, no la dirección exacta» y el envío pide confirmar.
- Guardar: quien puede guardar pone un nombre («Oficina») y toca «Guardar este lugar»; queda en los lugares guardados de toda la cuenta.
- Sin resultados: «No encontré esa dirección. Revisa que tenga calle, número y ciudad».
- Errores: sin llave o Google caído, o límite alcanzado, se explican en una frase y el diálogo queda abierto; los lugares guardados se pueden seguir enviando.

## Acceptance criteria
1. Given el diálogo abierto, When la persona lo mira, Then ve «Lugares guardados» y «Lugar nuevo» como dos opciones claras, y no hay ningún campo de coordenadas.
2. Given dirección «Calle 9 # 22-57» y ciudad «Bogotá», When toca «Buscar en el mapa», Then ve la dirección que entendió el mapa y un enlace «Ver en el mapa».
3. Given un resultado encontrado, When toca «Enviar ubicación», Then se envía una ubicación con las coordenadas calculadas, y el nombre y la dirección escritos si los puso.
4. Given que Google devuelve una ubicación aproximada, When se muestra el resultado, Then aparece el aviso de zona aproximada y el envío pide confirmación.
5. Given una dirección sin resultados, When se busca, Then se explica sin enviar nada.
6. Given que no hay llave configurada o Google no responde, When se busca, Then se explica la causa en una frase y los lugares guardados siguen disponibles.
7. Given un gerente con un resultado y un nombre, When toca «Guardar este lugar», Then el lugar aparece en «Lugares guardados» para toda la cuenta.
8. Given un asesor, When abre «Lugar nuevo», Then puede buscar y enviar pero no ve «Guardar este lugar».
9. Given una cuenta que ya hizo el máximo de búsquedas del minuto, When busca otra vez, Then recibe un aviso de espera y no se llama a Google.
10. Given la página `/privacidad`, When se lee, Then nombra al proveedor de mapas entre los proveedores externos.

## Points to clarify
- **suposición tomada** — solo Colombia: las búsquedas se limitan al país y el idioma es español. *Base:* las cuentas facturan en COP y las direcciones del equipo son colombianas. *Riesgo:* una cuenta que atienda a clientes de otro país no podría buscar sus direcciones.
- **suposición tomada** — límite de 30 búsquedas por minuto por cuenta. *Base:* sobra para atención humana y acota el gasto por error. *Riesgo:* una cuenta muy activa tendría que esperar; se ajusta con una variable.
- **suposición tomada** — hasta 3 coincidencias por búsqueda. *Base:* más confunde en el celular. *Riesgo:* una dirección ambigua con muchas homónimas pediría afinar la ciudad.
- **pregunta abierta** — (para la persona responsable) crear la llave de Google (producto «Geocoding API», restringida solo a ese servicio) y cargarla como `GOOGLE_MAPS_API_KEY` en Dokploy. Es un paso suyo: requiere su cuenta de Google con facturación. Sin ella la función no puede probarse con datos reales.
- **decisión diferida** — guardar en el servidor las búsquedas ya hechas para no pagar dos veces la misma. Fuera de este ciclo.
- **área no formulable** — mostrar el mapa dentro del diálogo en vez de abrirlo en otra pestaña. Se ve útil, pero implicaría otra llave y otro costo.
