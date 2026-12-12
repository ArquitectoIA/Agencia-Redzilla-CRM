---
status: reference
date: 2026-12-10
---

# VPS recomendado para el segundo servidor (Dokploy + app)

## Pregunta
Qué VPS de Hostinger sirve para poner Dokploy, desplegar la app en un VPS aparte y atender unos 100 usuarios, cada uno con unos 100 mensajes al día.

## Carga estimada
- 100 usuarios x 100 mensajes = unos 10.000 mensajes al día.
- Eso es menos de un mensaje cada 8 segundos de promedio, con picos en horas fuertes.
- Para el procesador es poco. Lo que pesa es la memoria (Dokploy, web, API, Postgres y Redis en el mismo servidor) y el disco (fotos, audios y videos que llegan por WhatsApp).

## Planes de Hostinger (página leída el 2026-12-10)
Precios en COP, pago por adelantado a 24 meses. La página no indica si incluye IVA. La oferta parecía un banner de Black Friday. La renovación es más cara.

| Plan | vCPU | RAM | Disco NVMe | Tráfico | Oferta/mes | Renovación/mes | Total 24 meses |
|---|---|---|---|---|---|---|---|
| KVM 1 | 1 | 4 GB | 50 GB | 4 TB | 19.900 | 38.900 | 477.600 |
| KVM 2 | 2 | 8 GB | 100 GB | 8 TB | 27.900 | 50.900 | 669.600 |
| KVM 4 | 4 | 16 GB | 200 GB | 16 TB | 38.900 | 97.900 | 933.600 |
| KVM 8 | 8 | 32 GB | 400 GB | 32 TB | 77.900 | 168.900 | 1.869.600 |

La página lista Dokploy entre los paneles y ofrece Docker. Sistemas disponibles: Ubuntu, Debian, AlmaLinux, Rocky y otros.

## Recomendación
- **KVM 2 (2 vCPU, 8 GB, 100 GB)**: el mínimo cómodo para 100 usuarios con Dokploy y la app en el mismo VPS.
- **KVM 4**: solo si se espera crecer pronto, guardar muchos archivos o hacer difusiones masivas. La renovación casi duplica la de KVM 2.
- **KVM 1 se queda corto**: con 4 GB y 1 procesador, Dokploy más la app más Postgres quedan al límite, y compilar la web en cada despliegue puede agotar la memoria.
- Un solo VPS con Dokploy y la app es lo más simple. Si se quisiera separar, un KVM 1 para Dokploy y un KVM 2 para la app.

## Cosas a vigilar
- El disco es lo primero que se llena (media de WhatsApp). Vigilarlo y planear dónde guardar los archivos a largo plazo.
- Las copias de la base de datos deben guardarse fuera del VPS (ver `deploy/README.md`).
- Confirmar el precio final y el IVA al pagar.
- Dokploy se instala a mano en Ubuntu con su script oficial; la página no dice que venga con un clic en un plan concreto.

## Qué no se midió
Los cálculos son estimados. No se midió el consumo real de memoria y procesador de la app en producción. Antes de comprar, mirar `docker stats` en el VPS actual para confirmar KVM 2.

## Relacionado
- `02-DOCS/wiki/ftd/despliegue-vps.md` (despliegue actual en el VPS de Hostinger).
- `deploy/README.md`.
