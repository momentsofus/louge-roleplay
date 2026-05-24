import http from 'node:http';
import https from 'node:https';
import { cookies } from 'next/headers';
import { API_BASE, API_ORIGIN } from './api';

export type BackendPage = {
  ok: boolean;
  status: number;
  url: string;
  html: string;
  loginRequired: boolean;
  contentType: string;
  error: string | null;
};

type BackendResponse = { status: number; headers: http.IncomingHttpHeaders; body: string };

function requestBackendHtml(path: string, cookieHeader: string): Promise<BackendResponse> {
  const upstreamUrl = new URL(path, API_BASE);
  return new Promise((resolve, reject) => {
    const transport = upstreamUrl.protocol === 'https:' ? https : http;
    const request = transport.request(
      upstreamUrl,
      {
        method: 'GET',
        headers: {
          accept: 'text/html,application/xhtml+xml',
          'accept-encoding': 'identity',
          host: upstreamUrl.host,
          ...(cookieHeader ? { cookie: cookieHeader } : {})
        }
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        response.on('end', () => {
          resolve({
            status: response.statusCode || 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );
    request.on('error', reject);
    request.end();
  });
}

export async function backendGet(path: string): Promise<BackendPage> {
  const cookieHeader = (await cookies()).toString();
  try {
    const response = await requestBackendHtml(path, cookieHeader);
    const location = String(response.headers.location || '');
    const contentType = String(response.headers['content-type'] || '');
    const loginRequired = response.status >= 300 && response.status < 400 && location.includes('/login');
    const isHtml = /^\s*(?:text\/html|application\/xhtml\+xml)\b/i.test(contentType) || /^\s*(?:<!doctype html|<html\b)/i.test(response.body);
    const html = !loginRequired && isHtml ? response.body : '';
    let error: string | null = null;
    if (!loginRequired && response.status !== 304 && !isHtml) {
      error = `Expected HTML from legacy backend but received ${contentType || 'unknown content type'}`;
      console.error('[next-backendGet] non-html backend response', { path, status: response.status, contentType, apiBase: API_BASE });
    } else if (response.status >= 500 && !loginRequired) {
      error = `Legacy backend returned HTTP ${response.status}`;
      console.error('[next-backendGet] backend error html', { path, status: response.status, contentType, apiBase: API_BASE });
    } else if (!html && !loginRequired) {
      error = 'Legacy backend returned an empty HTML response';
      console.error('[next-backendGet] empty backend html', { path, status: response.status, location, contentType, apiBase: API_BASE });
    }
    return { ok: response.status >= 200 && response.status < 300 && isHtml, status: response.status, url: path, html, loginRequired, contentType, error };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[next-backendGet] failed to fetch backend html', { path, apiBase: API_BASE, error: message });
    return { ok: false, status: 502, url: path, html: '', loginRequired: false, contentType: '', error: `Failed to fetch legacy backend HTML: ${message}` };
  }
}

export function decodeEntities(value = '') {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x2F;/g, '/')
    .trim();
}

export function stripTags(value = '') {
  return decodeEntities(value.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
}

export function textBetween(html: string, start: string, end: string) {
  const i = html.indexOf(start);
  if (i < 0) return '';
  const j = html.indexOf(end, i + start.length);
  if (j < 0) return '';
  return html.slice(i + start.length, j);
}

export function attr(source: string, name: string) {
  const re = new RegExp(`${name}=["']([^"']*)["']`, 'i');
  return decodeEntities(source.match(re)?.[1] || '');
}

export function blocks(html: string, className: string) {
  const out: string[] = [];
  const marker = className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<([a-z0-9-]+)([^>]*class=["'][^"']*${marker}[^"']*["'][^>]*)>`, 'gi');
  let match = re.exec(html);
  while (match) {
    const tag = match[1];
    const start = match.index;
    const pos = re.lastIndex;
    let depth = 1;
    const tagRe = new RegExp(`</?${tag}\\b[^>]*>`, 'gi');
    tagRe.lastIndex = pos;
    let tagMatch = tagRe.exec(html);
    while (tagMatch) {
      if (tagMatch[0][1] === '/') depth -= 1;
      else depth += 1;
      if (depth === 0) {
        out.push(html.slice(start, tagRe.lastIndex));
        re.lastIndex = tagRe.lastIndex;
        break;
      }
      tagMatch = tagRe.exec(html);
    }
    match = re.exec(html);
  }
  return out;
}

export function firstText(html: string, selectorClass: string) {
  return stripTags(blocks(html, selectorClass)[0] || '');
}

export async function fetchBackendHtml(path: string) {
  const page = await backendGet(path);
  return page.html || null;
}

export function assetUrl(path: string) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path) || path.startsWith('data:')) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (normalizedPath.startsWith('/public/uploads/')) return normalizedPath;
  return new URL(normalizedPath, API_ORIGIN).toString();
}
