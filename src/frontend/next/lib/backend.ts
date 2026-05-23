import { cookies } from 'next/headers';
import { API_BASE } from './api';

export type BackendPage = { ok: boolean; status: number; url: string; html: string; loginRequired: boolean };

export async function backendGet(path: string): Promise<BackendPage> {
  const cookieHeader = (await cookies()).toString();
  const response = await fetch(new URL(path, API_BASE), {
    cache: 'no-store',
    redirect: 'manual',
    headers: {
      accept: 'text/html,application/xhtml+xml',
      ...(cookieHeader ? { cookie: cookieHeader } : {})
    }
  });
  const location = response.headers.get('location') || '';
  const loginRequired = response.status >= 300 && response.status < 400 && location.includes('/login');
  const html = loginRequired ? '' : await response.text().catch(() => '');
  return { ok: response.ok, status: response.status, url: path, html, loginRequired };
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
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    const tag = match[1];
    const start = match.index;
    let pos = re.lastIndex;
    let depth = 1;
    const tagRe = new RegExp(`</?${tag}\\b[^>]*>`, 'gi');
    tagRe.lastIndex = pos;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(html))) {
      if (m[0][1] === '/') depth -= 1;
      else depth += 1;
      if (depth === 0) {
        out.push(html.slice(start, tagRe.lastIndex));
        re.lastIndex = tagRe.lastIndex;
        break;
      }
    }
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

export function backendAction(path: string) {
  return new URL(path, API_BASE).toString();
}

export function assetUrl(path: string) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path) || path.startsWith('data:')) return path;
  return new URL(path, API_BASE).toString();
}
