# Redzy API (NestJS + Prisma). Imagen única: compila y arranca aplicando migraciones.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates ffmpeg \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@12.21.0

RUN mkdir /app && chown node:node /app
USER node
WORKDIR /app
# Carpeta privada de los archivos que se envían por las conversaciones (en producción es un volumen).
RUN mkdir -p /app/data/media

COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY --chown=node:node prisma ./prisma
# prisma.config.ts exige DATABASE_URL al cargarse; este valor de relleno solo sirve para `prisma generate`.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" pnpm install --frozen-lockfile

COPY --chown=node:node nest-cli.json tsconfig.json tsconfig.build.json ./
COPY --chown=node:node src ./src
RUN pnpm build

# Las herramientas locales (tsx para la semilla de Prisma) deben estar en el PATH del contenedor.
ENV PATH=/app/node_modules/.bin:$PATH
ENV NODE_ENV=production
EXPOSE 4000
# Aplica las migraciones pendientes y arranca la API.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/main"]
