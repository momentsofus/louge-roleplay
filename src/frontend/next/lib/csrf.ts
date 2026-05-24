import { backendGet } from './backend';

export function extractCsrfToken(html: string) {
  const meta = html.match(/<meta\b[^>]*name=["']csrf-token["'][^>]*content=["']([^"']*)["'][^>]*>/i);
  if (meta?.[1]) return meta[1];
  const input = html.match(/<input\b[^>]*name=["']_csrf["'][^>]*value=["']([^"']*)["'][^>]*>/i);
  return input?.[1] || '';
}

export async function fetchCsrfToken(path = '/login') {
  const page = await backendGet(path);
  return extractCsrfToken(page.html || '');
}
