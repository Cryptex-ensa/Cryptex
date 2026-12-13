FROM node:22-alpine

# OpenSSL est nécessaire à Prisma sur Alpine
RUN apk add --no-cache openssl
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate
COPY src ./src
COPY tests ./tests
COPY vitest.config.js ./

# Ne pas tourner en root : l'image Node fournit l'utilisateur "node"
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]