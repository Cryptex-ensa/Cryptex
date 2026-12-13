import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './services/prisma.js';

const server = app.listen(env.PORT, () => {
  console.info(`Cryptex API démarrée sur le port ${env.PORT}`);
});

async function shutdown(signal) {
  console.info(`${signal} reçu, arrêt en cours.`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
