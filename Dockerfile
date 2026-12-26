FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg qpdf curl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts/copy-assets.mjs scripts/
RUN npm ci
COPY . .
RUN npx next build && npm prune --omit=dev --ignore-scripts && mkdir -p /data && chown -R node:node /app/.next /data
ENV NODE_ENV=production STORAGE_DIR=/data PORT=3000
USER node
EXPOSE 3000
HEALTHCHECK CMD curl -fs http://127.0.0.1:${PORT}/api/health || exit 1
CMD ["sh", "-c", "npm run db:migrate && npm run db:setup && npm run db:bank && npx next start -H 0.0.0.0 -p ${PORT}"]
