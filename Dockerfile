FROM node:22-bookworm AS webdata
WORKDIR /data
COPY server/webdata/ ./
RUN cat part-* > Island.data.gz && sha256sum -c checksum && gzip -t Island.data.gz
COPY server/packages.mjs ./
RUN node packages.mjs /data

FROM node:22-bookworm
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY server/screens.mjs server/main.mjs server/google.mjs server/game.mjs server/database.mjs server/mail.mjs server/balance.mjs ./
COPY server/config/ ./config/
COPY server/web.mjs ./
COPY server/coop.mjs ./
COPY server/public/ ./public/
COPY --from=webdata /data/Island.data.gz ./public/Build/Island.data.gz
COPY --from=webdata /data/parts/ ./public/Build/parts/
COPY --from=webdata /data/packages.json ./public/Build/
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","main.mjs"]
