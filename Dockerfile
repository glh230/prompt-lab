# PromptLab — Multi-stage Dockerfile
# Stage 1: Install dependencies
FROM node:20-alpine AS deps
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev

# Stage 2: Final image
FROM node:20-alpine
LABEL maintainer="PromptLab" \
      version="1.0.0" \
      description="AI Prompt Engineering & A/B Testing Platform"

WORKDIR /app

# Copy backend
COPY --from=deps /app/backend/node_modules ./backend/node_modules
COPY backend/ ./backend/

# Copy frontend static files
COPY frontend/ ./frontend/

# Create data directory for SQLite
RUN mkdir -p /app/data && chown -R node:node /app

# Use non-root user
USER node

ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/app/data/promptlab.db

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3000/api/health || exit 1

CMD ["node", "backend/src/server.js"]
