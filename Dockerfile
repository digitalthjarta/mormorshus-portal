# Byggs för aarch64 (Raspberry Pi) av GitHub Actions och körs som Home Assistant-tillägg.
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY app/web app/web
RUN npm run build

FROM node:26-alpine
ARG BUILD_VERSION=dev
ARG BUILD_ARCH=aarch64
LABEL io.hass.version="${BUILD_VERSION}" \
      io.hass.type="addon" \
      io.hass.arch="${BUILD_ARCH}" \
      org.opencontainers.image.source="https://github.com/digitalthjarta/mormorshus-portal"
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY app/server app/server
COPY content content
COPY --from=build /app/dist dist
EXPOSE 8080
CMD ["node", "app/server/main.ts"]
