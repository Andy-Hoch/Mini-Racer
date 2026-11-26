# syntax=docker/dockerfile:1

# 1. Build: läuft auf der Architektur des Build-Rechners (schnell, keine Emulation).
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/sim/package.json packages/sim/
COPY apps/client/package.json apps/client/
RUN npm ci
COPY . .
RUN npm run build

# 2. Laufzeit: kleiner nginx ohne Root-Rechte, der nur die fertigen Dateien ausliefert.
#    Diese Stufe wird für die Ziel-Architektur (ARM) gebaut.
FROM nginxinc/nginx-unprivileged:stable-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/client/dist /usr/share/nginx/html
EXPOSE 80 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/up || exit 1
