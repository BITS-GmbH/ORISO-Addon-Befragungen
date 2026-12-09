FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine
WORKDIR /app
# The image tag (0.1.0-<commit>): manifest version and build segment of the UI paths.
ARG ADDON_VERSION=0.1.0-dev
ENV NODE_ENV=production NODE_NO_WARNINGS=1 PORT=8080 ADDON_VERSION=$ADDON_VERSION
COPY --from=deps /app/node_modules node_modules
COPY package.json ./
COPY src src
COPY ui ui
USER node
EXPOSE 8080
CMD ["node", "src/server.mjs"]
