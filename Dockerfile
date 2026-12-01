# Production image for the Next.js app, plus a `tools` stage that can run the db scripts.
#
# On the VPS (decision 241) CI builds two targets and pushes them to GHCR:
#   runner  → ghcr.io/avznog/football-manager          `node server.js`
#   migrate → ghcr.io/avznog/football-manager-migrate  `db/migrate.ts`, run by deploy/deploy.sh as
#                                                       the owner role before each rollout
#
# Five stages:
#   deps    — every dependency, dev included, installed once from the lockfile
#   tools   — deps + the source tree, so `npm run db:migrate` / `db:bootstrap` can run (target it
#             from compose; it is never the default)
#   builder — `next build` with `output: "standalone"` switched on by NEXT_OUTPUT_STANDALONE
#   migrate — tsx and the three packages `db/migrate.ts` imports, plus the committed migrations
#   runner  — the standalone server alone, no npm, no dev dependencies
#
# Node 22 matches the version CI uses. The slim Debian base is deliberate: `@node-rs/argon2` ships
# prebuilt glibc binaries, and Alpine's musl would send it to a source build.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS tools
WORKDIR /app
COPY . .
# `next build` has not run here, and must not: this stage exists for `tsx db/*.ts` only.

FROM deps AS builder
WORKDIR /app
COPY . .
# Traced standalone output rather than the whole node_modules tree. See decision 077.
ENV NEXT_OUTPUT_STANDALONE=1
ENV NEXT_TELEMETRY_DISABLED=1
# No DATABASE_URL here on purpose: decision 075 says a build must not need a database.
RUN npm run build

FROM node:22-bookworm-slim AS migrate
WORKDIR /app
ENV NODE_ENV=production
# From the lockfile install: no new resolution, the same versions CI tests.
COPY --from=deps /app/node_modules/tsx ./node_modules/tsx
COPY --from=deps /app/node_modules/esbuild ./node_modules/esbuild
COPY --from=deps /app/node_modules/@esbuild ./node_modules/@esbuild
COPY --from=deps /app/node_modules/get-tsconfig ./node_modules/get-tsconfig
COPY --from=deps /app/node_modules/resolve-pkg-maps ./node_modules/resolve-pkg-maps
COPY --from=deps /app/node_modules/drizzle-orm ./node_modules/drizzle-orm
COPY --from=deps /app/node_modules/postgres ./node_modules/postgres
COPY --from=deps /app/node_modules/dotenv ./node_modules/dotenv
COPY package.json tsconfig.json ./
COPY db/migrate.ts ./db/
COPY db/migrations ./db/migrations
USER node
# DATABASE_URL is the owner role's URL: deploy/deploy.sh moves MIGRATE_DATABASE_URL into migrate.env.
CMD ["node", "node_modules/tsx/dist/cli.mjs", "db/migrate.ts"]

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# `next build` writes the standalone server, its traced dependencies, and nothing else.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

# The base image already carries an unprivileged `node` user.
USER node
EXPOSE 3000
# /api/health checks the database too (200 or 503). Node's own fetch: the slim image has no wget or
# curl. 127.0.0.1, not localhost: the server binds IPv4 and localhost may resolve to ::1 first.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
