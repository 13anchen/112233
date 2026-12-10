FROM node:24-alpine AS build
WORKDIR /app
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build:standalone

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 HYDROLAB_PYTHON=/opt/ml/bin/python
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv libgomp1 && rm -rf /var/lib/apt/lists/*
COPY requirements-ml.txt ./
RUN python3 -m venv /opt/ml && /opt/ml/bin/pip install --no-cache-dir -r requirements-ml.txt && /opt/ml/bin/pip install --no-cache-dir 'torch==2.4.1+cpu' --index-url https://download.pytorch.org/whl/cpu --extra-index-url https://pypi.org/simple
COPY --from=build /app/dist/client ./dist/client
COPY --from=build /app/server/provider.mjs /app/server/standalone.mjs /app/server/agent-tools.mjs /app/server/local-files.mjs /app/server/ml-jobs.mjs /app/server/ml_runner.py /app/server/ml_core.py ./server/
RUN mkdir -p /app/.local/ml && chown -R node:node /app/.local
USER node
EXPOSE 8080
CMD ["node", "server/standalone.mjs"]
