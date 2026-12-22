# Registry manifest inspected 2026-12-01; updates require renewed build/security evidence.
FROM node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS build
WORKDIR /workspace
RUN npm install --global pnpm@9.15.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json tsconfig.base.json tsconfig.tools.json ./
COPY packages/ministry/package.json packages/ministry/tsconfig*.json ./packages/ministry/
RUN pnpm install --frozen-lockfile
COPY packages/ministry/src ./packages/ministry/src
COPY migrations ./migrations
COPY scripts ./scripts
COPY LICENSE THIRD_PARTY_NOTICES.md ./
ARG REVISION
ENV MINISTRY_BUILD_REVISION=$REVISION
RUN test -n "$REVISION" && pnpm release:pack

FROM node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS runtime
WORKDIR /app
ENV NODE_ENV=production MINISTRY_PORT=8080
COPY --from=build --chown=node:node /workspace/.local/release-app ./
USER node
EXPOSE 8080
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.MINISTRY_PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/server.js"]
