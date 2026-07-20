FROM node:20-bookworm-slim

WORKDIR /app

ENV HOST=0.0.0.0
ENV DISABLE_SCRAPERS=true

COPY package.json package-lock.json ./
# Instalar también devDependencies (typescript) para poder compilar
RUN npm ci --include=dev

COPY tsconfig.json ./
COPY src ./src

RUN npm run build && npm prune --omit=dev

ENV NODE_ENV=production

EXPOSE 3030

CMD ["node", "dist/dashboard/server.js"]
