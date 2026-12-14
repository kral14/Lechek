FROM node:22-bookworm
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY server/main.mjs server/game.mjs server/database.mjs ./
COPY server/config/ ./config/
USER node
EXPOSE 8080
CMD ["node","main.mjs"]
