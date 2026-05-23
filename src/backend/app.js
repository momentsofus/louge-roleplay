/**
 * @file src/backend/app.js
 * @description 楼阁 Fastify 后端装配入口：原生插件承载静态资源、压缩、视图、会话和路由兼容层。
 */

const fastify = require('fastify');

const config = require('../config');
const logger = require('../lib/logger');
const { getDbType, query } = require('../lib/db');
const { redisClient, isRedisReal } = require('../lib/redis');
const { startLiveReloadWatcher, liveReloadSseHandler } = require('../services/live-reload-service');
const { registerWebRoutes } = require('../routes/web-routes');
const {
  registerFastifyInfrastructure,
  registerFastifyHooks,
  createRouteRegistrar,
} = require('./fastify-compat');

async function createApp() {
  const server = fastify({
    logger: false,
    trustProxy: config.trustProxy,
    genReqId: () => require('node:crypto').randomUUID(),
  });

  await registerFastifyInfrastructure(server);
  registerFastifyHooks(server);

  const app = createRouteRegistrar(server, server.view.bind(server));
  if (config.liveReloadEnabled) {
    app.get('/__live-reload/events', liveReloadSseHandler);
  }
  registerWebRoutes(app);
  startLiveReloadWatcher();

  server.setNotFoundHandler(async (request, reply) => {
    const req = request.raw;
    const res = reply.raw;
    req.t = req.t || ((key) => key);
    res.locals = res.locals || {};
    reply.code(404).type('text/html; charset=utf-8');
    const { renderPage } = require('../server-helpers');
    renderPage(res, 'error', {
      title: req.t('页面不存在'),
      message: req.t('找不到 {path}，请确认地址是否正确。', { path: req.path || request.url }),
      errorCode: 'NOT_FOUND',
      requestId: req.requestId,
    });
  });

  return server;
}

function logStartup() {
  logger.info('Application started successfully', {
    ...config.getPrivacySafeSummary(),
    dbType: getDbType(),
    redisMode: isRedisReal() ? 'redis' : 'memory',
    routeMode: 'fastify-native-routes-with-compat-registrar',
    staticMount: '/public',
    debugFeatures: [
      'requestId logging',
      'linear chat loading',
      'linear chat UX',
      'assistant rewrites',
      'branch editing',
      'frontend/backend split',
    ],
  });
}

module.exports = { createApp, logStartup };
