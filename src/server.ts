// ============================================================================
// FILE: src/server.ts
// Production HTTP Server Entrypoint with Graceful Shutdown
// ============================================================================
import { loadEnv } from './config/env.js';
import { prisma, disconnectDatabase } from './db/client.js';
import { buildApp } from './app.js';

async function startServer() {
  const env = loadEnv();
  const app = await buildApp({ prisma, env });

  const shutdown = async (signal: string) => {
    app.log.info(`[LAMBERTI OS] ${signal} qabul qilindi, server xavfsiz to‘xtatilmoqda...`);
    await app.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  try {
    await app.listen({ host: env.HOST, port: env.PORT });
    app.log.info(
      `[LAMBERTI OS] Fastify API server ishga tushdi: http://${env.HOST}:${env.PORT}`
    );
  } catch (err) {
    app.log.error(err, 'Serverni ishga tushirishda xatolik');
    await disconnectDatabase();
    process.exit(1);
  }
}

startServer();
