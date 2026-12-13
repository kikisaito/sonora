# Imagen de producción de Sonora (app web). El worker usa la misma imagen
# en su propia etapa: `docker build --target worker` (ver el final del archivo).

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Worker (tareas programadas): misma base, otro proceso.
#   docker build --target worker -t sonora-worker .
FROM build AS worker
ENV NODE_ENV=production
RUN addgroup -S sonora && adduser -S sonora -G sonora && chown -R sonora:sonora /app
USER sonora
CMD ["npx", "tsx", "src/worker/index.ts"]

# Imagen por defecto (última etapa): la app web
FROM node:24-alpine AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Usuario sin privilegios (nunca root)
RUN addgroup -S sonora && adduser -S sonora -G sonora
COPY --from=build --chown=sonora:sonora /app/.next/standalone ./
COPY --from=build --chown=sonora:sonora /app/.next/static ./.next/static
COPY --from=build --chown=sonora:sonora /app/public ./public
USER sonora
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
