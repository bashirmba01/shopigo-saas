# Shopigo backend — Node 20, production API image.
FROM node:20-alpine

WORKDIR /app

# Install prod dependencies first (better layer caching).
COPY package*.json ./
RUN npm ci --omit=dev

# Copy the application source only (see .dockerignore for the rest).
COPY src ./src

EXPOSE 4000

# Liveness: the backend answers GET /api/health with {"ok":true,...}
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:${PORT:-4000}/api/health | grep -q '"ok":true' || exit 1

CMD ["node", "src/index.js"]
