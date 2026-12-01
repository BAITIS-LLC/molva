# Classroom API — node + tsx runs the TS workspace sources directly.
FROM node:24-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
COPY server ./server
COPY apps/studio/package.json apps/studio/package.json
COPY apps/classroom/package.json apps/classroom/package.json
RUN npm ci --omit=dev || npm install --omit=dev
# tsx is a devDep but the runtime loader — install it explicitly for prod
RUN npm install --no-save tsx@4
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s \
  CMD wget -qO- http://127.0.0.1:8787/healthz || exit 1
CMD ["npx", "tsx", "server/classroom/src/main.ts"]
