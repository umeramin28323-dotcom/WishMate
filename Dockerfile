FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev --no-audit && ./node_modules/.bin/prisma generate
COPY src ./src
ENV NODE_ENV=production PORT=10000
USER node
EXPOSE 10000
CMD ["sh","-c","./node_modules/.bin/prisma migrate deploy && exec node --experimental-strip-types src/server.ts"]
