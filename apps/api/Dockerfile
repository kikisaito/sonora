# Imagen de la API de Sonora. Se construye desde la RAÍZ del monorepo:
#   docker build -f apps/api/Dockerfile -t sonora-api .
#   docker build -f apps/api/Dockerfile --target worker -t sonora-worker .

FROM node:24-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --workspace @sonora/api --include-workspace-root

FROM node:24-alpine AS build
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
RUN addgroup -S sonora && adduser -S sonora -G sonora && chown -R sonora:sonora /repo
USER sonora
WORKDIR /repo/apps/api
CMD ["npx", "tsx", "src/worker/index.ts"]

# Imagen por defecto (última etapa): la API HTTP
FROM node:24-alpine AS api
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=4000 HOSTNAME=0.0.0.0
# Usuario sin privilegios (nunca root)
RUN addgroup -S sonora && adduser -S sonora -G sonora
COPY --from=build --chown=sonora:sonora /repo/apps/api/.next/standalone ./
COPY --from=build --chown=sonora:sonora /repo/apps/api/.next/static ./apps/api/.next/static
USER sonora
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
CMD ["node", "apps/api/server.js"]
