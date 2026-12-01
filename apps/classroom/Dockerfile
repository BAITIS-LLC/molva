# Classroom web — vite build → nginx static + /api reverse proxy.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/classroom ./apps/classroom
RUN npm ci --workspace=apps/classroom --include-workspace-root || npm install
RUN npm run build --workspace=apps/classroom
FROM nginx:alpine
COPY --from=build /app/apps/classroom/dist /usr/share/nginx/html
COPY apps/classroom/nginx.conf /etc/nginx/conf.d/default.conf
HEALTHCHECK --interval=30s CMD wget -qO- http://127.0.0.1/ || exit 1
