FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/studio ./apps/studio
RUN npm ci --workspace=apps/studio --include-workspace-root || npm install
RUN npm run build --workspace=apps/studio
FROM nginx:alpine
COPY --from=build /app/apps/studio/dist /usr/share/nginx/html
HEALTHCHECK --interval=30s CMD wget -qO- http://127.0.0.1/ || exit 1
