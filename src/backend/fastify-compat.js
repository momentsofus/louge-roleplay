/**
 * @file src/backend/fastify-compat.js
 * @description
 * Small compatibility layer that lets legacy Express-style route modules register on Fastify
 * while preserving frontend contracts. It intentionally supports only the response/request
 * APIs used by Louge route handlers, so new backend routes can still be written natively.
 */

'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const fastifyStatic = require('@fastify/static');
const fastifyFormbody = require('@fastify/formbody');
const fastifyCompress = require('@fastify/compress');
const fastifyHelmet = require('@fastify/helmet');
const fastifyView = require('@fastify/view');
const ejs = require('ejs');
const fastifyCookie = require('@fastify/cookie');
const fastifySession = require('@fastify/session');
const fastifyMultipart = require('@fastify/multipart');

const config = require('../config');
const { createSessionStore } = require('./session-store');
const { csrfProtection } = require('../middleware/csrf');
const { requestContext } = require('../middleware/request-context');
const { attachI18n } = require('../middleware/i18n');
const { errorHandler } = require('../middleware/error-handler');
const { appendDailyLog } = require('../services/log-service');
const { buildCspDirectives } = require('./csp');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const CHARACTER_UPLOAD_DIR = path.join(PROJECT_ROOT, 'public', 'uploads', 'characters');
const ALLOWED_IMAGE_TYPES = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);
const TAVERN_IMPORT_FILE_FIELD = 'cards';
const CHARACTER_IMAGE_FIELDS = new Set(['avatarImage', 'backgroundImage']);

fs.mkdirSync(CHARACTER_UPLOAD_DIR, { recursive: true });

function shouldParseMultipart(request) {
  const contentType = String(request.headers['content-type'] || '').toLowerCase();
  return contentType.includes('multipart/form-data') && typeof request.parts === 'function';
}

function normalizeMultipartFieldValue(value, previousValue) {
  if (previousValue === undefined) return value;
  if (Array.isArray(previousValue)) return [...previousValue, value];
  return [previousValue, value];
}

async function parseMultipartIntoLegacyShape(request) {
  if (!shouldParseMultipart(request)) return;

  const fields = {};
  const files = {};
  for await (const part of request.parts()) {
    if (part.type === 'field') {
      fields[part.fieldname] = normalizeMultipartFieldValue(part.value, fields[part.fieldname]);
      continue;
    }

    const filename = path.basename(String(part.filename || 'upload'));
    const mimetype = String(part.mimetype || '').toLowerCase();
    const chunks = [];
    let size = 0;
    for await (const chunk of part.file) {
      size += chunk.length;
      chunks.push(chunk);
    }
    const buffer = Buffer.concat(chunks);
    const file = {
      fieldname: part.fieldname,
      originalname: filename,
      encoding: part.encoding,
      mimetype,
      size,
      buffer,
    };

    if (CHARACTER_IMAGE_FIELDS.has(part.fieldname)) {
      if (!ALLOWED_IMAGE_TYPES.has(mimetype)) {
        const error = new Error('IMAGE_TYPE_NOT_SUPPORTED');
        error.code = 'IMAGE_TYPE_NOT_SUPPORTED';
        throw error;
      }
      if (size > 3 * 1024 * 1024) {
        const error = new Error('IMAGE_FILE_TOO_LARGE');
        error.code = 'LIMIT_FILE_SIZE';
        throw error;
      }
      const ext = ALLOWED_IMAGE_TYPES.get(mimetype);
      const storedFilename = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;
      const storedPath = path.join(CHARACTER_UPLOAD_DIR, storedFilename);
      await fs.promises.writeFile(storedPath, buffer);
      Object.assign(file, {
        destination: CHARACTER_UPLOAD_DIR,
        filename: storedFilename,
        path: storedPath,
      });
    }

    if (part.fieldname === TAVERN_IMPORT_FILE_FIELD && size > 10 * 1024 * 1024) {
      const error = new Error('LIMIT_FILE_SIZE');
      error.code = 'LIMIT_FILE_SIZE';
      throw error;
    }

    if (!files[part.fieldname]) files[part.fieldname] = [];
    files[part.fieldname].push(file);
  }

  if (Object.values(files).flat().length > 30) {
    const error = new Error('LIMIT_FILE_COUNT');
    error.code = 'LIMIT_FILE_COUNT';
    throw error;
  }
  if ((files.avatarImage?.length || 0) > 1 || (files.backgroundImage?.length || 0) > 1) {
    const error = new Error('LIMIT_UNEXPECTED_FILE');
    error.code = 'LIMIT_UNEXPECTED_FILE';
    throw error;
  }

  request.body = fields;
  request.raw.body = fields;
  request.raw.files = files;
}


function responseFinished(res) {
  return Boolean(res?.__fastifyCompat?.sent || res?.writableEnded || res?.headersSent);
}

function runConnectMiddleware(fn, req, res) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (error) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve();
    };
    const next = (error) => settle(error);
    try {
      const result = fn(req, res, next);
      if (result && typeof result.then === 'function') {
        result.then(() => settle(), settle);
      }
      if (responseFinished(res)) {
        settle();
        return;
      }
      const done = res.__fastifyCompat?.done;
      if (done && typeof done.then === 'function') {
        done.then(() => settle(), settle);
      }
    } catch (error) {
      settle(error);
    }
  });
}

function runLegacyHandler(fn, req, res) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (error) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve();
    };
    const next = (error) => settle(error);
    try {
      const result = fn(req, res, next);
      if (result && typeof result.then === 'function') {
        result.then(() => settle(), settle);
        return;
      }
      if (responseFinished(res)) {
        settle();
        return;
      }
      const done = res.__fastifyCompat?.done;
      if (done && typeof done.then === 'function') {
        done.then(() => settle(), settle);
      }
      if (fn.length >= 3) {
        setTimeout(() => settle(), 25);
        return;
      }
      settle();
    } catch (error) {
      settle(error);
    }
  });
}

function accepts(req, type) {
  const acceptHeader = String(req.headers.accept || '');
  if (!acceptHeader || acceptHeader.includes('*/*')) return type;
  if (type === 'json' && acceptHeader.includes('application/json')) return type;
  if (type === 'html' && acceptHeader.includes('text/html')) return type;
  if (type === 'text' && acceptHeader.includes('text/plain')) return type;
  return false;
}

function syncSessionHelpers(rawReq, request) {
  const session = rawReq.session;
  if (!session || session.__fastifyCompatSessionSynced) return;

  const originalRegenerate = typeof session.regenerate === 'function' ? session.regenerate.bind(session) : null;
  if (originalRegenerate) {
    session.regenerate = (keys, callback) => {
      if (typeof keys === 'function') {
        callback = keys;
        keys = undefined;
      }
      const sync = () => {
        rawReq.session = request.session;
        syncSessionHelpers(rawReq, request);
      };
      if (typeof callback === 'function') {
        return originalRegenerate(keys, (error) => {
          sync();
          callback(error);
        });
      }
      return originalRegenerate(keys).then(
        (value) => {
          sync();
          return value;
        },
        (error) => {
          sync();
          throw error;
        }
      );
    };
  }

  const originalDestroy = typeof session.destroy === 'function' ? session.destroy.bind(session) : null;
  if (originalDestroy) {
    session.destroy = (callback) => {
      const sync = () => {
        rawReq.session = request.session;
      };
      if (typeof callback === 'function') {
        return originalDestroy((error) => {
          sync();
          callback(error);
        });
      }
      return originalDestroy().then(
        (value) => {
          sync();
          return value;
        },
        (error) => {
          sync();
          throw error;
        }
      );
    };
  }

  Object.defineProperty(session, '__fastifyCompatSessionSynced', {
    value: true,
    enumerable: false,
    configurable: true,
  });
}

function decorateRequest(rawReq, request) {
  rawReq.id = request.id;
  rawReq.params = request.params || {};
  rawReq.query = request.query || {};
  rawReq.body = request.body || {};
  rawReq.files = rawReq.files || request.files || {};
  rawReq.session = request.session;
  syncSessionHelpers(rawReq, request);
  rawReq.sessionStore = request.sessionStore;
  rawReq.hostname = request.hostname;
  rawReq.ip = request.ip;
  rawReq.ips = request.ips || [];
  rawReq.protocol = request.protocol;
  rawReq.secure = request.protocol === 'https';
  rawReq.path = request.url.split('?')[0] || '/';
  rawReq.originalUrl = request.url;
  rawReq.baseUrl = '';
  rawReq.get = (name) => rawReq.headers[String(name || '').toLowerCase()];
  rawReq.header = rawReq.get;
  rawReq.accepts = (...types) => {
    for (const type of types.flat()) {
      const matched = accepts(rawReq, type);
      if (matched) return matched;
    }
    return false;
  };
}

function decorateResponse(rawReq, rawRes, reply, viewRenderer) {
  if (!rawRes.locals) rawRes.locals = {};
  if (!rawRes.__fastifyCompat) {
    let resolveDone;
    let doneSettled = false;
    const done = new Promise((resolve) => {
      resolveDone = (value) => {
        if (doneSettled) return;
        doneSettled = true;
        resolve(value);
      };
    });
    rawRes.__fastifyCompat = {
      write: rawRes.write.bind(rawRes),
      end: rawRes.end.bind(rawRes),
      setHeader: rawRes.setHeader.bind(rawRes),
      getHeader: rawRes.getHeader.bind(rawRes),
      flushHeaders:
        typeof rawRes.flushHeaders === 'function' ? rawRes.flushHeaders.bind(rawRes) : null,
      pending: [],
      sent: false,
      done,
      resolveDone,
    };
  }
  rawRes.req = rawReq;
  rawRes.statusCode = reply.statusCode || rawRes.statusCode || 200;
  rawRes.status = (code) => {
    reply.code(code);
    rawRes.statusCode = code;
    return rawRes;
  };
  rawRes.type = (value) => {
    reply.type(value);
    return rawRes;
  };
  rawRes.set = (name, value) => {
    if (typeof name === 'object' && name) {
      for (const [key, headerValue] of Object.entries(name)) rawRes.__fastifyCompat.setHeader(key, headerValue);
      return rawRes;
    }
    rawRes.__fastifyCompat.setHeader(name, value);
    return rawRes;
  };
  rawRes.header = rawRes.set;
  rawRes.setHeader = (name, value) => {
    rawRes.__fastifyCompat.setHeader(name, value);
    return rawRes;
  };
  rawRes.getHeader = (name) => rawRes.__fastifyCompat.getHeader(name);
  rawRes.cookie = (name, value, options = {}) => {
    reply.setCookie(name, String(value), options);
    return rawRes;
  };
  rawRes.clearCookie = (name, options = {}) => {
    reply.clearCookie(name, { path: '/', ...options });
    return rawRes;
  };
  rawRes.write = (chunk, encoding, callback) => rawRes.__fastifyCompat.write(chunk, encoding, callback);
  rawRes.end = (chunk, encoding, callback) => {
    rawRes.__fastifyCompat.sent = true;
    rawRes.__fastifyCompat.resolveDone();
    return rawRes.__fastifyCompat.end(chunk, encoding, callback);
  };
  rawRes.flushHeaders = () => {
    if (rawRes.__fastifyCompat.flushHeaders) rawRes.__fastifyCompat.flushHeaders();
    return rawRes;
  };
  rawRes.json = (payload) => {
    if (rawRes.__fastifyCompat.sent || rawRes.writableEnded || reply.sent) return rawRes;
    rawRes.__fastifyCompat.sent = true;
    reply.type('application/json; charset=utf-8').send(payload);
    rawRes.__fastifyCompat.resolveDone();
    return rawRes;
  };
  rawRes.send = (payload) => {
    if (rawRes.__fastifyCompat.sent || rawRes.writableEnded || reply.sent) return rawRes;
    if (Buffer.isBuffer(payload)) {
      rawRes.__fastifyCompat.sent = true;
      reply.send(payload);
      rawRes.__fastifyCompat.resolveDone();
      return rawRes;
    }
    if (payload !== null && typeof payload === 'object') {
      return rawRes.json(payload);
    }
    if (!rawRes.getHeader('content-type')) {
      reply.type('text/html; charset=utf-8');
    }
    rawRes.__fastifyCompat.sent = true;
    reply.send(payload == null ? '' : String(payload));
    rawRes.__fastifyCompat.resolveDone();
    return rawRes;
  };
  rawRes.redirect = (statusOrUrl, maybeUrl) => {
    if (rawRes.__fastifyCompat.sent || rawRes.writableEnded || reply.sent) return rawRes;
    const statusCode = typeof statusOrUrl === 'number' ? statusOrUrl : 302;
    const url = typeof statusOrUrl === 'number' ? maybeUrl : statusOrUrl;
    rawRes.__fastifyCompat.sent = true;
    reply.redirect(url, statusCode);
    rawRes.__fastifyCompat.resolveDone();
    return rawRes;
  };
  rawRes.render = (view, params = {}, callback) => {
    const data = { ...rawRes.locals, ...params };
    const pending = viewRenderer(view, data)
      .then((html) => {
        if (typeof callback === 'function') {
          const beforeCount = rawRes.__fastifyCompat.pending.length;
          callback(null, html);
          if (rawRes.__fastifyCompat.pending.length > beforeCount) {
            return Promise.allSettled(rawRes.__fastifyCompat.pending.slice(beforeCount));
          }
          return undefined;
        }
        if (!rawRes.__fastifyCompat.sent && !rawRes.writableEnded) {
          rawRes.setHeader('content-type', 'text/html; charset=utf-8');
          rawRes.__fastifyCompat.sent = true;
          rawRes.__fastifyCompat.end(html);
          rawRes.__fastifyCompat.resolveDone();
        }
        return undefined;
      })
      .catch((error) => {
        if (typeof callback === 'function') {
          callback(error);
          return undefined;
        }
        throw error;
      });
    rawRes.__fastifyCompat.pending.push(pending);
    return rawRes;
  };
  rawRes.format = (handlers) => {
    const accepted = rawReq.accepts(Object.keys(handlers).filter((key) => key !== 'default'));
    const handler = handlers[accepted] || handlers.default;
    if (handler) handler();
    return rawRes;
  };
}

async function drainPendingRenders(rawRes) {
  while (rawRes.__fastifyCompat?.pending?.length) {
    const batch = rawRes.__fastifyCompat.pending.splice(0);
    if (!batch.length) break;
    await Promise.allSettled(batch);
  }
}

function toFastifyPath(routePath) {
  return String(routePath).replace(/:([A-Za-z0-9_]+)/g, ':$1');
}

function createRouteRegistrar(server, viewRenderer) {
  const methods = ['get', 'post', 'put', 'patch', 'delete', 'all'];
  const registrar = {};

  for (const method of methods) {
    registrar[method] = (routePath, ...handlers) => {
      const fastifyMethod = method === 'delete' ? 'delete' : method;
      server[fastifyMethod](toFastifyPath(routePath), async (request, reply) => {
        const req = request.raw;
        const res = reply.raw;
        decorateRequest(req, request);
        decorateResponse(req, res, reply, viewRenderer);

        try {
          await parseMultipartIntoLegacyShape(request);
          decorateRequest(req, request);
          for (const handler of handlers) {
            if (reply.sent || res.writableEnded || res.__fastifyCompat?.sent) break;
            await runLegacyHandler(handler, req, res);
            await drainPendingRenders(res);
          }
          await drainPendingRenders(res);
          if (!res.__fastifyCompat?.sent && !res.writableEnded && !reply.sent) {
            await Promise.race([
              res.__fastifyCompat.done,
              new Promise((resolve) => setTimeout(resolve, 1000)),
            ]);
          }
          if (!res.__fastifyCompat?.sent && !res.writableEnded && !reply.sent) {
            reply.send('');
          }
        } catch (error) {
          await runLegacyErrorHandler(error, req, res, reply);
        }
      });
    };
  }

  registrar.use = (...args) => {
    throw new Error(`Fastify native migration does not support app.use in route modules: ${args[0] || ''}`);
  };
  registrar.set = () => registrar;
  registrar.disable = () => registrar;
  registrar.enable = () => registrar;
  return registrar;
}

async function runLegacyErrorHandler(error, req, res, reply) {
  if (reply.sent || res.writableEnded) return;
  try {
    await new Promise((resolve, reject) => {
      const next = (nextError) => (nextError ? reject(nextError) : resolve());
      errorHandler(error, req, res, next);
      resolve();
    });
  } catch (handlerError) {
    req.log?.error?.(handlerError);
    if (!reply.sent) reply.code(500).type('text/plain').send('Internal Server Error');
  }
}

function buildFastifyCspDirectives(config) {
  const directives = buildCspDirectives(config);
  return {
    ...directives,
    scriptSrc: directives.scriptSrc.map((item) =>
      typeof item === 'function' ? (_request, reply) => `'nonce-${reply?.raw?.locals?.cspNonce || ''}'` : item
    ),
  };
}

async function registerFastifyInfrastructure(server) {
  await server.register(fastifyCookie);
  await server.register(fastifySession, {
    secret: config.sessionSecret,
    cookieName: 'louge.sid',
    store: createSessionStore(),
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: config.cookieSecure,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      sameSite: 'lax',
      path: '/',
    },
  });
  await server.register(fastifyCompress, {
    threshold: 1024,
    encodings: ['gzip', 'deflate', 'br'],
    customTypes: /^text\/(?!event-stream)|application\/(?!x-ndjson)/,
  });
  await server.register(fastifyFormbody, { bodyLimit: 256 * 1024 });
  await server.register(fastifyMultipart, {
    limits: {
      fileSize: 10 * 1024 * 1024,
      files: 30,
    },
  });
  await server.register(fastifyView, {
    engine: { ejs },
    root: path.join(__dirname, '..', 'views'),
  });
  await server.register(fastifyStatic, {
    root: path.join(__dirname, '..', 'frontend', 'public'),
    prefix: '/public/',
    decorateReply: false,
    etag: true,
    lastModified: true,
    maxAge: '7d',
    immutable: true,
    setHeaders(res, filePath) {
      if (/[/\\]uploads[/\\]/.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        return;
      }
      if (/\.(?:html?|json|webmanifest)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
      }
    },
  });
  await server.register(fastifyHelmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: buildFastifyCspDirectives(config),
    },
  });
}

function registerFastifyHooks(server) {
  server.addHook('onRequest', async (request, reply) => {
    const line = `${request.ip || '-'} - - [${new Date().toUTCString()}] "${request.method} ${request.url} HTTP/${request.raw.httpVersion}"`;
    appendDailyLog('access', line);
    request.raw.log = request.log;
    decorateRequest(request.raw, request);
    decorateResponse(request.raw, reply.raw, reply, request.server.view.bind(request.server));
    await runConnectMiddleware(requestContext, request.raw, reply.raw);
  });

  server.addHook('preHandler', async (request, reply) => {
    decorateRequest(request.raw, request);
    decorateResponse(request.raw, reply.raw, reply, request.server.view.bind(request.server));
    await runConnectMiddleware(csrfProtection, request.raw, reply.raw);
    if (responseFinished(reply.raw) || reply.sent) return;
    await runConnectMiddleware(attachI18n, request.raw, reply.raw);
  });
}

module.exports = {
  registerFastifyInfrastructure,
  registerFastifyHooks,
  createRouteRegistrar,
};
