---
type: spec
title: Spec — A1 · Registro público
description: QUÉ y POR QUÉ de que un negocio cree su cuenta solo, verifique su correo y recupere su contraseña.
tags: [sdd, spec, autenticacion, registro]
timestamp: 2026-12-14T12:00:00Z
topic: sdd
slug: a1-registro-publico
status: clarified
branch: feat/a1-registro-publico
---

# Spec — A1 · Registro público

> Ficha: `producto/etapa-01-tareas.md` (A1) · Módulo M1 de `producto/etapa-01-prd.md`.
> La persona responsable confirmó el 2026-12-14: correo desde Google Workspace, agencia aparte, migración aprobada y no cambiar el diseño del ingreso.

## Problem & why
Las cuentas las crea el operador a mano. Nadie puede empezar solo ni recuperar su contraseña.

## Cost of not building it
No se puede vender sin intervención del equipo; A2, A3, A8, A9 y C1 dependen de esto.

## The cheapest alternative
Seguir creando cuentas a mano y cambiar claves por pedido. No cumple el plan de la etapa 01.

## Goals
- Crear cuenta desde el ingreso con nombre del negocio, correo y contraseña.
- Verificar el correo antes de entrar.
- Recuperar la contraseña de punta a punta.

## Non-goals / out of scope
- Google y Facebook (A8, A9), prueba de 5 días (A2), bienvenida (C1).
- El botón «Correo» (entrar con enlace) sigue igual.
- Rediseñar la página de ingreso.

## Users & context
Dueños de negocio, muchos desde el celular. El envío de correos lo reutilizará Juan Pablo (A3).

## What the user can do
Crear su cuenta, reenviarse el correo, verificarlo, pedir y usar un enlace para cambiar la contraseña.

## What result they get
Una cuenta propia como dueño, con los valores por defecto, en la prueba de 5 días, y entra a la bandeja.

## What it must respect
Constitución 3, 5, 7, 10, 13 y 14. Cada cuenta ve solo sus datos. El estándar de celular.

## How it proves it
Vitest (unidad y e2e contra base propia) y Playwright a 375 px y 1366 px, incluido el recorrido completo con el correo escrito a disco.

## Behaviour
- La cuenta no existe hasta que se abre el enlace y se escribe la contraseña elegida y se toca «Verificar». Antes solo hay un registro pendiente.
- El correo de verificación no lleva nada escrito por quien pide la cuenta (el nombre del negocio no viaja).
- Aceptar una invitación con un correo que ya tiene usuario exige la contraseña de ese usuario: el enlace también lo conoce quien invita, y con el registro abierto invita cualquiera.
- Las cuentas registradas solas van a la agencia «Redzy · Registro público», distinta de la agencia Redzilla.
- Los correos se envían por SMTP (Google) o, fuera de producción y sin credenciales, se escriben a una carpeta.
- En producción sin credenciales, registro y recuperación responden que aún no están disponibles.
- En las cuentas registradas solas, la invitación al equipo llega por correo a la persona invitada y quien invita no ve el enlace; en las cuentas que crea el equipo, sigue como hoy.
- Cambiar la contraseña borra todas las sesiones de esa persona.

## Acceptance criteria
- Given un correo nuevo, When se registra, Then recibe un enlace y todavía no puede entrar.
- Given ese enlace, When se verifica, Then existe su cuenta con él como dueño y entra a la bandeja.
- Given alguien que registró el correo de otra persona, When esa persona abre el enlace sin saber esa contraseña, Then no se crea ninguna cuenta.
- Given una invitación a un correo que ya tiene usuario, When quien tiene el enlace no sabe su contraseña, Then no obtiene sesión ni se une.
- Given un enlace usado o vencido, When se abre otra vez, Then se rechaza.
- Given un correo ya registrado, When se registra, Then la respuesta es igual y le llega un correo para entrar o recuperar; no se crea nada.
- Given una cuenta nueva, When otra cuenta o un miembro de la agencia Redzilla intenta leerla, Then recibe 403 (salvo el operador).
- Given una contraseña olvidada, When usa el enlace, Then entra con la nueva y la vieja y las sesiones anteriores dejan de servir.
- Given muchos intentos seguidos, When sigue pidiendo, Then se frena.

## Points to clarify
- **suposición tomada** — una persona que ya tiene usuario (por ejemplo, asesor de otra empresa) no puede registrarse otra vez con el mismo correo. *Base:* M1, «nunca crea una duplicada». *Riesgo:* quien quiera su propio negocio con ese correo debe pedirlo al equipo.
- **suposición tomada** — no se toca la tabla de usuarios: como no hay usuarios sin verificar, no hace falta marcar a los actuales. *Riesgo:* ninguno de quedar fuera.
- **suposición tomada** — enlace de verificación 24 h, de contraseña 1 h; máximo 3 correos por dirección cada 15 minutos.
- **decisión diferida** — la prueba de 5 días (A2).
