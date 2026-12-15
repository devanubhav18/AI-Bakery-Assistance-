# ==============================================================================
# AI Bakery Assistant Pro — Production Multi-Stage Dockerfile (Phase 12)
# Supports managed PostgreSQL via PRISMA_SCHEMA=prisma/schema.postgres.prisma
# ==============================================================================

FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

# 1. Install production + build dependencies deterministically
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# 2. Generate Prisma Client (PostgreSQL by default) & build standalone Next.js bundle
FROM base AS builder
ARG PRISMA_SCHEMA=prisma/schema.postgres.prisma
ENV NEXT_OUTPUT_STANDALONE=true
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Dummy syntax-valid URL only for prisma generate + next static build (never connects)
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build?schema=public"
RUN npx prisma generate --schema=${PRISMA_SCHEMA}
RUN npm run build

# 3. Minimal non-root runtime image
FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=builder --chown=nextjs:nodejs /app/prisma/schema.postgres.prisma ./prisma/schema.postgres.prisma
COPY --from=builder --chown=nextjs:nodejs /app/scripts ./scripts
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma ./node_modules/@prisma

RUN mkdir -p /app/public/uploads /app/backups && \
    chown -R nextjs:nodejs /app/public/uploads /app/backups

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
