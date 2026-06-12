# === Video Data Crawler - Dockerfile ===
# Deploy the Feishu Base plugin server with Playwright + Chromium
#
# Build:
#   docker build -t feishu-video-crawler .
#
# Run:
#   docker run -d -p 3000:3000 --name feishu-plugin feishu-video-crawler
#
# With restart policy:
#   docker run -d -p 3000:3000 --restart=always --name feishu-plugin feishu-video-crawler

FROM node:20-slim

# Install Chromium dependencies for Playwright
RUN apt-get update && apt-get install -y \
  libnss3 \
  libnspr4 \
  libatk-bridge2.0-0 \
  libatk1.0-0 \
  libcups2 \
  libdrm2 \
  libdbus-1-3 \
  libxkbcommon0 \
  libxcomposite1 \
  libxdamage1 \
  libxfixes3 \
  libxrandr2 \
  libgbm1 \
  libpango-1.0-0 \
  libcairo2 \
  libasound2 \
  libatspi2.0-0 \
  fonts-noto-cjk \
  --no-install-recommends \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies (use package.json only for caching)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Install Playwright Chromium browser
RUN npx playwright install chromium

# Copy application code
COPY server/ ./server/
COPY src/ ./src/
COPY icon.svg ./

# Run as non-root user
RUN useradd -m appuser && chown -R appuser:appuser /app
USER appuser

EXPOSE 3000

CMD ["node", "server/index.js"]
