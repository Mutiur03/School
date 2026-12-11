# syntax=docker/dockerfile:1

# Pin via build-arg in CI for stable cache, e.g. NODE_IMAGE=node:22-bookworm-slim@sha256:...
ARG NODE_IMAGE=node:22-bookworm-slim

# ---------------- RUNTIME OS DEPS (cache-friendly) ----------------
# Own stage: rebuilds only when this RUN / NODE_IMAGE changes — not when app code changes.
FROM ${NODE_IMAGE} AS runtime-base

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    ca-certificates \
    fonts-liberation \
    libnss3 \
    libatk-bridge2.0-0 \
    libgtk-3-0 \
    libx11-xcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxrandr2 \
    libgbm1 \
    curl \
    netcat-traditional \
    postgresql-client \
    && apt-get clean && rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/*

# ---------------- BUILD STAGE ----------------
FROM ${NODE_IMAGE} AS builder

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true

RUN corepack enable

WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches patches
COPY packages/shared-schemas/package.json packages/shared-schemas/
COPY apps/server/package.json apps/server/

RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --filter server...

COPY packages/shared-schemas packages/shared-schemas
COPY apps/server apps/server

RUN pnpm --filter @school/shared-schemas build

WORKDIR /app/apps/server
RUN pnpm run build

# ---------------- RUNTIME STAGE ----------------
FROM runtime-base AS runtime

ENV NODE_ENV=production

RUN corepack enable

WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches patches
COPY packages/shared-schemas/package.json packages/shared-schemas/
COPY apps/server/package.json apps/server/

RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --ignore-scripts --filter server...

# GeoIP (db-ip city lite): offline lookup for the city shown on active sessions. Own layer before
# the app code so code changes don't redownload it; GEOIP_MONTH (set by CI) refreshes it monthly.
# A failed download never fails the build: the server then runs without locations.
# GEOIP_DB_URL = direct .mmdb/.mmdb.gz link, or "none" to skip.
ARG GEOIP_DB_URL=
ARG GEOIP_MONTH=
ENV GEOIP_DB_PATH=/opt/geoip/dbip-city-lite.mmdb
COPY apps/server/scripts/download-geoip.mjs /tmp/download-geoip.mjs
RUN echo "geoip month: ${GEOIP_MONTH}" && mkdir -p /opt/geoip \
    && GEOIP_DB_URL="${GEOIP_DB_URL}" node /tmp/download-geoip.mjs "${GEOIP_DB_PATH}"; \
    rm -f /tmp/download-geoip.mjs

COPY --from=builder /app/packages/shared-schemas/dist /app/packages/shared-schemas/dist
COPY --from=builder /app/apps/server/dist /app/apps/server/dist
COPY --from=builder /app/apps/server/prisma /app/apps/server/prisma
COPY --from=builder /app/apps/server/prisma.config.ts /app/apps/server/prisma.config.ts
COPY --from=builder /app/apps/server/public /app/apps/server/public

WORKDIR /app/apps/server

RUN mkdir -p logs

CMD ["node", "--import", "./dist/instrument.js", "dist/main.js"]
