FROM node:26-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5180
COPY --chown=node:node server.mjs package.json ./
COPY --chown=node:node public ./public
USER node
EXPOSE 5180
CMD ["node", "server.mjs"]
