FROM node:22-bookworm
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY server/screens.mjs server/main.mjs server/google.mjs server/game.mjs server/database.mjs server/mail.mjs server/balance.mjs ./
COPY server/config/ ./config/
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","main.mjs"]
