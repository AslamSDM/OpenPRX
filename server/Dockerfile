# Stage 1: Build frontend
FROM node:22-alpine AS frontend
WORKDIR /build
RUN npm i -g pnpm@latest
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY src ./src
COPY tsconfig.json tsconfig.node.json vite.config.ts index.html ./
RUN pnpm build

# Stage 2: Build server
FROM node:22-alpine AS server-build
WORKDIR /build/server
RUN npm i -g pnpm@latest
COPY server/package.json server/pnpm-lock.yaml ./
ENV PNPM_CONFIG_STRICT_DEP_BUILDS=false
RUN pnpm install --no-frozen-lockfile --ignore-scripts
RUN cp -r node_modules esbuild_node_modules 2>/dev/null || true
COPY server/src ./src
COPY server/tsconfig.json ./
RUN pnpm rebuild esbuild || true
RUN pnpm build

# Stage 3: Production
FROM node:22-alpine
WORKDIR /app
COPY --from=server-build /build/server/dist ./dist
COPY --from=server-build /build/server/node_modules ./node_modules
COPY --from=server-build /build/server/package.json ./
COPY --from=frontend /build/dist ./public

EXPOSE 8787
CMD ["node", "dist/index.js"]
