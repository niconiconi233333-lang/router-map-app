# STAGE 1: Build the frontend
FROM --platform=$BUILDPLATFORM node:20-slim AS build-stage
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# STAGE 2: Run the production server
FROM node:20-slim AS production-stage
WORKDIR /app

# Set production environment
ENV NODE_ENV=production
ENV PORT=3001

# AI Configuration Defaults (Optional to override at runtime)
ENV KIMI_BASE_URL=https://api.moonshot.cn/v1
ENV KIMI_MODEL=moonshot-v1-8k

# Copy only package files first
COPY package*.json ./

# Install production dependencies
# Special handling for sqlite3: Build from source to ensure GLIBC compatibility
RUN apt-get update && \
    apt-get install -y python3 make g++ && \
    npm install --production --build-from-source sqlite3 && \
    npm install --production && \
    apt-get purge -y python3 make g++ && \
    apt-get autoremove -y && \
    rm -rf /var/lib/apt/lists/*

# Copy built frontend assets
COPY --from=build-stage /app/dist ./dist

# Copy backend source
COPY server ./server

# Create data directory for SQLite persistence
RUN mkdir -p /app/data && chown node:node /app/data

# Use a non-root user for security
USER node

# Expose the API and Web port
EXPOSE 3001

# Final run command
CMD ["node", "server/index.js"]
