FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/.output/public ./.output/public
USER node
ENV NODE_ENV=production PORT=5105
EXPOSE 5105
CMD ["npm", "run", "start"]
