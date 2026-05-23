import http from 'node:http';
import https from 'node:https';
import { API_BASE } from './api';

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

function copyRequestHeaders(source: Headers): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [key, value] of source.entries()) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower)) continue;
    if (lower === 'host') continue;
    headers[key] = value;
  }
  return headers;
}

function copyResponseHeaders(source: http.IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(source)) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower)) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else if (typeof value === 'string') {
      headers.set(key, value);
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
        headers: copyRequestHeaders(request.headers)
      },
      (upstreamResponse) => {
        const chunks: Buffer[] = [];
        upstreamResponse.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        upstreamResponse.on('end', () => {
          const responseBody = request.method.toUpperCase() === 'HEAD' ? null : Buffer.concat(chunks);
          const headers = copyResponseHeaders(upstreamResponse.headers);
          headers.delete('content-security-policy');
          headers.delete('content-security-policy-report-only');
          resolve(new Response(responseBody, {
            status: upstreamResponse.statusCode || 502,
            statusText: upstreamResponse.statusMessage,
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
