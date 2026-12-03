# Slack notifier. Zero dependencies: just Node (from nas-base) and server.mjs.
FROM nas-base:latest

WORKDIR /app
COPY --chown=node:node package.json server.mjs ./

ENV PORT=3105
EXPOSE 3105
CMD ["node", "server.mjs"]
