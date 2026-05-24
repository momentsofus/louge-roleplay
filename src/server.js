/**
 * @file src/server.js
 * @description 一键启动入口：只保留 bootstrap、异常退出和监听。应用装配已下沉到 src/backend/app.js。
 */

const logger = require('./lib/logger');
const config = require('./config');
const { waitReady: waitDbReady } = require('./lib/db');
const { initRedis } = require('./lib/redis');
const { recoverInterruptedLlmJobs } = require('./services/llm-usage-service');
const { createApp, logStartup } = require('./backend/app');

let server;

function shutdown(signal) {
  logger.warn('Application shutdown requested', { signal });
  if (server) {
    server.close(() => {
      logger.info('HTTP server closed', { signal });
      process.exit(0);
    });
    setTimeout(() => {
      logger.error('Forced shutdown after timeout', { signal });
      process.exit(1);
    }, 10000).unref();
    return;
  }
  process.exit(0);
}

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    error: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined,
  });
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception; exiting process', { error: error.message, stack: error.stack });
  process.exit(1);
});

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

async function bootstrap() {
  if (process.env.NODE_ENV === 'production' && config.productionFailFast) {
    if (config.sessionSecretIsEphemeral) {
      throw new Error('SESSION_SECRET is required in production');
    }
    if (!config.cookieSecure) {
      throw new Error('COOKIE_SECURE=true is required in production');
    }
  }

  await waitDbReady();
  logger.info('[bootstrap] 数据库已就绪');

  const recoveredJobCount = await recoverInterruptedLlmJobs();
  if (recoveredJobCount > 0) {
    logger.warn('[bootstrap] 已恢复上次进程遗留的 LLM 队列任务', { recoveredJobCount });
  }

  await initRedis();
  logger.info('[bootstrap] Redis 初始化完成');

  server = await createApp();
  await server.listen({ port: config.port, host: '0.0.0.0' });
  logStartup();
  logger.info(`Fastify server listening on http://0.0.0.0:${config.port}`);
}

bootstrap().catch((error) => {
  logger.error('Application bootstrap failed', { error: error.message, stack: error.stack });
  process.exit(1);
});
