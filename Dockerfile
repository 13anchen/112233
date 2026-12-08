FROM node:24-alpine AS build
WORKDIR /app
RUN npm install --global pnpm@11.25.0
COPY hydrolab-source.tar.gz /tmp/hydrolab-source.tar.gz
RUN tar -xzf /tmp/hydrolab-source.tar.gz -C /app
RUN pnpm install --frozen-lockfile
RUN pnpm run build:standalone

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
COPY --from=build /app/dist/client ./dist/client
COPY --from=build /app/server/provider.mjs /app/server/standalone.mjs ./server/
USER node
EXPOSE 8080
CMD ["node", "server/standalone.mjs"]
