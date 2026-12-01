FROM node:20-slim

# Install Python 3 (+ python->python3 symlink for yt-dlp-exec) and FFmpeg
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python-is-python3 \
    ffmpeg \
    ca-certificates \
    && ln -sf /usr/bin/python3 /usr/bin/python \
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
