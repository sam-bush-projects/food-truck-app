# The site's image. Build from the repository root:
#   docker build --file packages/web/Dockerfile --tag food-truck-app .
FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS base

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/web/package.json packages/web/
# The pnpm version is the one `packageManager` names.
RUN npm install --global "$(node -p 'require("./package.json").packageManager')" \
  && pnpm install --frozen-lockfile --prod --ignore-scripts --filter @ai-bootstrap/web

FROM base
LABEL org.opencontainers.image.source=https://github.com/sam-bush-projects/food-truck-app
ENV NODE_ENV=production HOST=0.0.0.0 DATABASE_PATH=/data/food-truck-map.db
COPY --from=deps /app /app
WORKDIR /app/packages/web
COPY packages/web/src src
COPY packages/web/public public
# The map of the launch area.
COPY packages/web/map/map.pmtiles map/map.pmtiles
# A new volume mounted here takes this owner.
RUN mkdir /data && chown 1000:1000 /data
USER 1000:1000
CMD ["node", "src/server.ts"]
