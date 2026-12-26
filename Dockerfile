# syntax=docker/dockerfile:1
# Official Node image, tag 26.13.0-bookworm-slim.
# The digest identifies its reviewed multi-platform OCI index (linux/amd64 and linux/arm64).
FROM node:26.13.0-bookworm-slim@sha256:add5c17c14752c54d2f3d519ec46a3815684d41c33f198bcb09fb998f7dcbf68 AS base

FROM base AS dependencies
WORKDIR /app
# Workspace manifests must be present for a locked workspace install.
COPY package.json package-lock.json ./
COPY packages/recipe-schema/package.json ./packages/recipe-schema/package.json
COPY packages/brand/package.json ./packages/brand/package.json
# Locked installation only; lifecycle scripts are intentionally disabled.
# Note: `--omit=dev` must not be used here. Astro resolves the Sharp image
# service through optionalDependencies, and omitting dev dependencies prunes
# that optional subtree, producing a builder that fails during image work.
RUN npm ci --ignore-scripts

FROM base AS builder
ARG VERSION=0.1.0
ARG REVISION=unknown
LABEL org.opencontainers.image.title="KitchooK! builder" \
      org.opencontainers.image.description="Build Markdown recipe collections into static KitchooK! sites." \
      org.opencontainers.image.source="https://github.com/Refueled/kitchook" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
ENV ASTRO_TELEMETRY_DISABLED=1 \
    HOME=/tmp/home \
    NPM_CONFIG_CACHE=/tmp/npm
COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
# Workspace symlinks in node_modules resolve once the package sources land here.
COPY --chown=node:node . .
COPY --chown=node:node infrastructure/builder/entrypoint.sh /usr/local/bin/kitchook-build
RUN chmod 0555 /usr/local/bin/kitchook-build && chown node:node /app

# The builder only needs read access to application code and executes as the
# unprivileged identity provided by the official Node image.
USER node
ENTRYPOINT ["/usr/local/bin/kitchook-build"]
CMD ["/input", "/output"]
