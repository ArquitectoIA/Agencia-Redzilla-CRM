# Redzy · API

NestJS 12 (monolito modular) + Prisma 7 + PostgreSQL + Redis/BullMQ + Socket.IO.

Ver el [README principal](../README.md) y la [arquitectura](../docs/arquitectura.md).

```bash
pnpm install
pnpm db:migrate && pnpm db:seed
pnpm start:dev     # http://localhost:4000/api · docs en /api/docs
pnpm test          # unitarias
pnpm test:e2e      # e2e (requiere la base de demo)
```
