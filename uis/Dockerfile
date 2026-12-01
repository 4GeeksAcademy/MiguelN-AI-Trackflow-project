FROM node:24-alpine

ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /workspace

# Run as the image's unprivileged `node` account, never root (OWASP A02:2025).
# Volumes created by an older, root-run image keep root as owner; fix them once with
#   docker compose run --rm --user root ui chown -R node:node /workspace
RUN chown node:node /workspace
USER node

COPY --chown=node:node website/package.json website/package-lock.json ./website/
COPY --chown=node:node backoffice/package.json backoffice/package-lock.json ./backoffice/
RUN npm --prefix website ci \
    && npm --prefix backoffice ci

COPY --chown=node:node . .
# .next is ignored by .dockerignore; create it here so the named volumes Compose
# mounts on it start owned by `node`, not root.
RUN mkdir -p website/.next backoffice/.next

EXPOSE 3000 3001
CMD ["sh", "./start.sh"]