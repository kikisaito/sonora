# Imagen de la web de Sonora (solo pantallas). Se construye desde la RAÍZ:
#   docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_URL=https://api.musica.kikisait0.me -t sonora-web .
# La dirección de la API se fija al compilar (variable NEXT_PUBLIC_*).

FROM node:24-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --workspace @sonora/web --include-workspace-root

FROM node:24-alpine AS build
WORKDIR /repo
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /repo/node_modules ./node_modules
COPY package.json ./
COPY packages/contracts packages/contracts
COPY apps/web apps/web
RUN npm run build -w @sonora/web

FROM node:24-alpine AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S sonora && adduser -S sonora -G sonora
COPY --from=build --chown=sonora:sonora /repo/apps/web/.next/standalone ./
COPY --from=build --chown=sonora:sonora /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=sonora:sonora /repo/apps/web/public ./apps/web/public
USER sonora
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3000/terminos || exit 1
CMD ["node", "apps/web/server.js"]
