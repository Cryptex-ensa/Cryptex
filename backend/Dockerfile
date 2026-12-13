FROM node:22-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate
COPY src ./src
COPY tests ./tests
COPY vitest.config.js ./

EXPOSE 3000
CMD ["node", "src/server.js"]
