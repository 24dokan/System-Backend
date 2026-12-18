# The website. Next.js builds a "standalone" bundle: a small server with only the files it needs.
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Next.js fixes the /api forwarding address when it builds, not when it starts, so the API's address on the
# private network has to be known here. "api" is the service name in docker-compose.prod.yml.
ARG API_URL=http://api:3000
# Empty = the site lives at the root of its address. "/exporters" = https://your-domain/exporters (see docs/DEPLOY-DIGITALOCEAN.md).
ARG BASE_PATH=
ENV API_URL=$API_URL BASE_PATH=$BASE_PATH NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-slim AS run
WORKDIR /app
ARG BASE_PATH=
# HOSTNAME=0.0.0.0: Docker sets HOSTNAME to the container id, and Next.js then listens only on that address, so the health check on 127.0.0.1 failed.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001 HOSTNAME=0.0.0.0 BASE_PATH=$BASE_PATH
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/public ./public
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD curl -fsS "http://127.0.0.1:3001${BASE_PATH}/" || exit 1
CMD ["node", "server.js"]
