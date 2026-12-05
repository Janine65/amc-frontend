# --- Stage 1: Build ---
# Tipp: für volle Reproduzierbarkeit Digest pinnen:
#   FROM node:24-bookworm-slim@sha256:<digest> AS builder
FROM node:24-bookworm-slim AS builder

ENV PNPM_HOME="/pnpm" \
    PATH="/pnpm:$PATH" \
    CI=true

WORKDIR /app

# pnpm via corepack (offizieller Node-Mechanismus, reproduzierbar)
# Version entspricht "packageManager" in package.json
RUN corepack enable && corepack prepare pnpm@10.16.0 --activate

# Erst nur Lockfiles kopieren -> bessere Layer-Caching für Dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# Jetzt erst restliche Sourcen kopieren
COPY . .
RUN pnpm run build --prod

# --- Stage 2: Runtime ---
# Non-root NGINX (läuft als UID 101, kann an Ports >= 1024 binden -> 4200 passt)
FROM nginxinc/nginx-unprivileged:stable-alpine

USER root
RUN apk update \
    && apk del nginx-module-geoip nginx-module-image-filter nginx-module-njs nginx-module-xslt \
    && sed -i -E '/^nginx=/s/=[^=]+$//' /etc/apk/world \
    && apk upgrade --no-cache
USER nginx

# nginx.conf erst, damit Server-Block vor den Assets steht
COPY --chown=nginx:nginx nginx.conf /etc/nginx/conf.d/default.conf
# Angular esbuild-Builder legt die Browser-Assets unter dist/browser/ ab
COPY --from=builder --chown=nginx:nginx /app/dist/browser/ /usr/share/nginx/html/

EXPOSE 4200

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4200/ >/dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]
