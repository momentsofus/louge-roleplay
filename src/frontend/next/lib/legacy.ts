import http from 'node:http';
import https from 'node:https';
import { API_BASE, API_ORIGIN } from './api';

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-encoding',
  'content-length'
]);

function copyRequestHeaders(source: Headers, upstreamUrl: URL): Record<string, string> {
  const headers: Record<string, string> = {};
  const forwardedHost = source.get('x-forwarded-host') || source.get('host') || upstreamUrl.host;
  const forwardedProto = source.get('x-forwarded-proto') || upstreamUrl.protocol.replace(':', '');
  const upstreamOriginForCsrf = `${forwardedProto}://${upstreamUrl.host}`;
  for (const [key, value] of source.entries()) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower)) continue;
    if (lower === 'host') continue;
    if (lower === 'accept-encoding') {
      headers['accept-encoding'] = 'identity';
      continue;
    }
    if (lower === 'origin') {
      headers.origin = upstreamOriginForCsrf;
      continue;
    }
    if (lower === 'referer') {
      try {
        const referer = new URL(value);
        referer.protocol = `${forwardedProto}:`;
        referer.host = upstreamUrl.host;
        headers.referer = referer.toString();
      } catch (_) {
        headers.referer = `${upstreamOriginForCsrf}/`;
      }
      continue;
    }
    headers[key] = value;
  }
  headers.host = upstreamUrl.host;
  if (!headers['accept-encoding']) headers['accept-encoding'] = 'identity';
  headers['x-forwarded-host'] = forwardedHost;
  headers['x-forwarded-proto'] = forwardedProto;
  return headers;
}

function rewriteLocation(value: string | undefined) {
  if (!value) return value;
  try {
    const apiOrigin = API_ORIGIN;
    const parsed = new URL(value, apiOrigin);
    if (parsed.origin !== apiOrigin) return value;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch (_) {
    return value;
  }
}

function copyResponseHeaders(source: http.IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(source)) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower)) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, lower === 'location' ? rewriteLocation(item) || item : item);
    } else if (typeof value === 'string') {
      headers.set(key, lower === 'location' ? rewriteLocation(value) || value : value);
    }
  }
  return headers;
}

async function readRequestBody(request: Request): Promise<Buffer | undefined> {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD') return undefined;
  const body = await request.arrayBuffer();
  return Buffer.from(body);
}

export async function proxyToLegacyBackend(request: Request, path: string): Promise<Response> {
  const incomingUrl = new URL(request.url);
  const upstreamUrl = new URL(path || '/', API_BASE);
  upstreamUrl.search = incomingUrl.search;
  const body = await readRequestBody(request);

  return new Promise<Response>((resolve, reject) => {
    const transport = upstreamUrl.protocol === 'https:' ? https : http;
    const upstreamRequest = transport.request(
      upstreamUrl,
      {
        method: request.method,
        headers: copyRequestHeaders(request.headers, upstreamUrl)
      },
      (upstreamResponse) => {
        const chunks: Buffer[] = [];
        upstreamResponse.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        upstreamResponse.on('end', () => {
          const responseBody = request.method.toUpperCase() === 'HEAD' || upstreamResponse.statusCode === 304 ? null : Buffer.concat(chunks);
          const headers = copyResponseHeaders(upstreamResponse.headers);
          headers.delete('content-security-policy');
          headers.delete('content-security-policy-report-only');
          const status = upstreamResponse.statusCode || 502;
          resolve(new Response(responseBody, {
            status,
            statusText: status === 304 ? undefined : upstreamResponse.statusMessage,
            headers
          }));
        });
      }
    );
    upstreamRequest.on('error', reject);
    if (body?.length) upstreamRequest.write(body);
    upstreamRequest.end();
  });
}
