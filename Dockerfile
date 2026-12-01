FROM node:20-slim

# Install Python 3 (needed by yt-dlp) and FFmpeg (audio/video mux, cover art & ID3 tags)
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    ffmpeg \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY public ./public
COPY server.js ./

ENV NODE_ENV=production
ENV DISABLE_LOCAL_HTTPS=1
ENV PORT=10000

EXPOSE 10000

CMD ["node", "server.js"]
