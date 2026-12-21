# syntax=docker/dockerfile:1
FROM node:26-alpine AS build
WORKDIR /workspace
ARG TARGETARCH
RUN apk add --no-cache binutils
RUN npm install --global pnpm@11.25.0
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm exec tsc --build --force \
  && pnpm --filter @sproutscout/catalog build-core-crops \
  && pnpm --filter @sproutscout/catalog build-output \
  && pnpm --filter @sproutscout/web build \
  && pnpm --filter @sproutscout/server exec tsc --build --force \
  && pnpm --filter @sproutscout/server deploy --prod --legacy /out/server
RUN case "$TARGETARCH" in \
      amd64) sqlite_binary=linuxmusl-x64.node ;; \
      arm64) sqlite_binary=linuxmusl-arm64.node ;; \
      *) echo "Unsupported target architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac \
  && sqlite_package=/out/server/node_modules/.pnpm/better-sqlite3@13.2.0/node_modules/better-sqlite3 \
  && find "$sqlite_package/prebuilds" -type f ! -name "$sqlite_binary" -delete \
  && rm -rf "$sqlite_package/deps" \
  && find /out/server -type f \( -name '*.d.ts' -o -name '*.d.mts' -o -name '*.map' \) -delete
RUN strip --strip-unneeded -o /usr/local/bin/node-stripped /usr/local/bin/node

FROM alpine:3.25 AS runtime
ENV NODE_ENV=production \
  PORT=3000 \
  DATA_DIR=/data \
  WEB_DIST_DIR=/app/web/dist \
  MIGRATIONS_DIR=/app/server/migrations
WORKDIR /app
RUN apk add --no-cache libstdc++ libatomic ca-certificates
RUN addgroup -S -g 1000 node && adduser -S -u 1000 -G node node
COPY --from=build /usr/local/bin/node-stripped /usr/local/bin/node
COPY --from=build --chown=node:node /out/server ./server
COPY --from=build --chown=node:node /workspace/apps/web/dist ./web/dist
RUN mkdir -p /data && chown node:node /data
USER node
RUN cd /app/server && node -e "const DB=require('better-sqlite3');const db=new DB(':memory:');db.prepare('select 1').get();db.close()"
RUN cd /app/server && node --input-type=module -e "await import('./dist/index.js')"
EXPOSE 3000
CMD ["node", "/app/server/dist/index.js"]
