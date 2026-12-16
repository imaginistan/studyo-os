# Stüdyo OS: 7/24 açık bir sunucuda (Oracle, Hetzner, evdeki eski bir bilgisayar) çalıştırmak için.
# Yerelde baslat.sh yeter; bu dosyayı sunucu/kur.sh kullanır.
FROM node:22-bookworm-slim AS derle
WORKDIR /app
# better-sqlite3 hazır ikili bulamazsa derleyebilsin
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 STUDYO_DATA_DIR=/app/data
COPY --from=derle --chown=node:node /app /app
# Syncthing ile aynı kullanıcı (1000): eşitlenen yazı odası dosyalarını ikisi de yazabilsin
USER node
VOLUME ["/app/data"]
EXPOSE 3333
CMD ["npx", "next", "start", "-p", "3333", "-H", "0.0.0.0"]
