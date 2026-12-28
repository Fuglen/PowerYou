FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund --ignore-scripts
COPY packages/ ./packages/
RUN ./node_modules/.bin/esbuild packages/mcp-server/main.ts --bundle --platform=node --packages=external --format=esm --outfile=server.mjs \
 && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server.mjs ./
USER node
ENV MCP_BIND=0.0.0.0 TZ=Europe/Copenhagen
EXPOSE 3000
CMD ["node", "server.mjs"]
