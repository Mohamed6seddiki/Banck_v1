# syntax=docker/dockerfile:1
# Multi-stage Node 20 LTS build. Stage 1 compiles native modules
# (better-sqlite3); stage 2 is a slim runtime.

# ---------- Stage 1: build ----------
FROM node:20-bookworm-slim AS build

# Build toolchain for native modules (better-sqlite3).
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install all workspace dependencies (compiles native modules here).
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
RUN npm ci

# Type-check / build workspaces.
RUN npm run build

# ---------- Stage 2: runtime ----------
FROM node:20-bookworm-slim AS runtime

# Minimal runtime deps (no build toolchain needed).
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy production dependencies and built artifacts from the build stage.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps ./apps
COPY package.json ./

# Persistent data & key directories (mounted as volumes in compose).
RUN mkdir -p /var/lib/hospital-node /etc/hospital-node/keys \
    && chmod 0700 /etc/hospital-node/keys

ENV NODE_ENV=production \
    PORT=8080 \
    DB_PATH=/var/lib/hospital-node/hospital.db \
    KEYS_DIR=/etc/hospital-node/keys \
    ENTRY=apps/node/src/index.ts

EXPOSE 8080

# Healthcheck hits the node's /api/v1/system/health once it's up.
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:8080/api/v1/system/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# ENTRY is overridden per-service in docker-compose.yml (node vs mock gateway).
CMD ["sh", "-c", "node --import tsx $ENTRY"]
