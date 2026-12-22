# syntax=docker/dockerfile:1

# 1. Build: läuft auf der Architektur des Build-Rechners (schnell, keine Emulation).
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/sim/package.json packages/sim/
COPY packages/protocol/package.json packages/protocol/
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
RUN npm ci
COPY . .
RUN npm run build

# 2. Nur die Pakete, die der Server zur Laufzeit braucht (reines JavaScript, läuft auf jeder Architektur).
FROM --platform=$BUILDPLATFORM node:24-alpine AS runtime-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/sim/package.json packages/sim/
COPY packages/protocol/package.json packages/protocol/
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
RUN npm ci --omit=dev --workspace @mini-racer/server --include-workspace-root=false \
  && rm -rf node_modules/@mini-racer

# 3. Laufzeit: ein Node-Prozess ohne Root-Rechte liefert Spiel, API und Online-Rennen aus.
FROM node:24-alpine
ENV NODE_ENV=production PORT=80,8080 DATA_DIR=/storage CLIENT_DIR=/app/client \
    TRUST_PROXY=loopback,linklocal,uniquelocal
WORKDIR /app
RUN mkdir -p /storage && chown node:node /storage
COPY deploy/hooks /hooks
COPY --from=runtime-deps /app/node_modules ./node_modules
COPY --from=build /app/apps/server/dist ./dist
COPY --from=build /app/apps/client/dist ./client
USER node
VOLUME /storage
EXPOSE 80 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/up || exit 1
CMD ["node", "--enable-source-maps", "dist/main.mjs"]
