# Imagen de la API de Sonora. Se construye desde la RAÍZ del monorepo:
#   docker build -f apps/api/Dockerfile -t sonora-api .
#   docker build -f apps/api/Dockerfile --target worker -t sonora-worker .

FROM node:26-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --workspace @sonora/api --include-workspace-root

FROM node:26-alpine AS build
WORKDIR /repo
COPY --from=deps /repo/node_modules ./node_modules
COPY package.json ./
COPY packages/contracts packages/contracts
COPY apps/api apps/api
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w @sonora/api

# Worker (tareas programadas): mismo código, otro proceso.
FROM build AS worker
ENV NODE_ENV=production
# El código es de root (solo lectura para el proceso); tsx guarda su caché en /tmp
RUN apk upgrade --no-cache && apk add --no-cache postgresql18-client && addgroup -S sonora && adduser -S sonora -G sonora
USER sonora
WORKDIR /repo/apps/api
CMD ["npx", "tsx", "src/worker/index.ts"]

# Imagen por defecto (última etapa): la API HTTP
FROM node:26-alpine AS api
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=4000 HOSTNAME=0.0.0.0
# Parches de seguridad del sistema; sin npm/npx en la imagen final (no hacen falta para ejecutar).
# Usuario sin privilegios (nunca root). El código es de root y de solo lectura para la app:
# si alguien la comprometiera, no podría reescribirla. Solo la caché de Next es escribible.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /usr/local/lib/node_modules/corepack /usr/local/bin/corepack \
 && addgroup -S sonora && adduser -S -H sonora -G sonora
COPY --from=build /repo/apps/api/.next/standalone ./
COPY --from=build /repo/apps/api/.next/static ./apps/api/.next/static
RUN mkdir -p apps/api/.next/cache && chown sonora:sonora apps/api/.next/cache
USER sonora
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
CMD ["node", "apps/api/server.js"]
