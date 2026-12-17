# Redzy web (Next.js). Las URLs públicas se incrustan al compilar, por eso son build args.
FROM node:22-bookworm-slim

RUN npm install -g pnpm@12.21.0

RUN mkdir /app && chown node:node /app
USER node
WORKDIR /app

COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY --chown=node:node . .

# Destino interno del rewrite /api/* (red de Docker) y origen público del socket (https://dominio).
ARG API_URL=http://backend:4000
ARG NEXT_PUBLIC_SOCKET_URL
# WhatsApp de asistencia (con indicativo, ej. 573001234567). Sin él, los enlaces de ayuda no llevan número.
ARG NEXT_PUBLIC_SOPORTE_WHATSAPP
# Calendario de Google Meet para la «llamada gratis» de la bienvenida (https). Sin él, el botón escribe por WhatsApp.
ARG NEXT_PUBLIC_LLAMADA_URL
ENV API_URL=$API_URL NEXT_PUBLIC_SOCKET_URL=$NEXT_PUBLIC_SOCKET_URL NEXT_PUBLIC_SOPORTE_WHATSAPP=$NEXT_PUBLIC_SOPORTE_WHATSAPP NEXT_PUBLIC_LLAMADA_URL=$NEXT_PUBLIC_LLAMADA_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

ENV NODE_ENV=production
EXPOSE 3000
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
