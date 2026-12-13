FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

# OpenSSL est nécessaire à Prisma sur Alpine
RUN apk add --no-cache openssl

COPY package*.json ./
RUN npm ci --omit=dev

COPY prisma ./prisma
RUN npx prisma generate

COPY . .

# Ne pas tourner en root : l'image Node fournit l'utilisateur "node"
USER node
EXPOSE 3000

# Crée/met à jour les tables, puis démarre le serveur
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]