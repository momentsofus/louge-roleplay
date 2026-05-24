import Script from 'next/script';
import { notFound, redirect } from 'next/navigation';
import { backendGet } from '@/lib/backend';
import { stripUnsafeHtmlBlocks } from '@/lib/html-safety';

export type LegacySearchParams = Record<string, string | string[] | undefined>;

type LegacyPageProps = {
  path: string;
  loginRedirect?: string;
};

type LegacyScript = {
  id: string;
  src: string;
  type: string;
  content: string;
};

type LegacyErrorStateProps = {
  status: number;
  path: string;
  contentType?: string;
};

export function legacyPath(path: string, searchParams?: LegacySearchParams) {
  if (!searchParams) return path;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) {
      for (const item of value) query.append(key, item);
    } else if (typeof value === 'string') {
      query.set(key, value);
    }
  }
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

function normalizeLegacyUrl(path: string, kind: 'asset' | 'link' | 'action' = 'link') {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      if ((url.hostname === '127.0.0.1' || url.hostname === 'localhost') && url.pathname.startsWith('/public/')) {
        return `${url.pathname}${url.search}${url.hash}`;
      }
    } catch {
      return path;
    }
    return path;
  }
  if (path.startsWith('data:') || path.startsWith('/_next') || path.startsWith('/legacy')) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (kind === 'action' && !normalized.startsWith('/public/')) {
    if (normalized.startsWith('/chat/') || normalized.startsWith('/conversations/')) return normalized;
    return `/legacy${normalized}`;
  }
  return normalized;
}

function rewriteDocumentUrls(html: string) {
  return html.replace(/(href|src|action)=(['"])([^'"]*)\2/g, (_m, attr, quote, url) => {
    const kind = attr === 'action' ? 'action' : 'link';
    return `${attr}=${quote}${normalizeLegacyUrl(url, kind)}${quote}`;
  });
}

function withoutScripts(html: string) {
  return stripUnsafeHtmlBlocks(html);
}

function extractBody(html: string) {
  const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || html;
  return rewriteDocumentUrls(withoutScripts(body));
}

function attr(tag: string, name: string) {
  return tag.match(new RegExp(`${name}=["']([^"']*)["']`, 'i'))?.[1] || '';
}

function extractStylesheets(html: string) {
  return [...html.matchAll(/<link\b[^>]*rel=["'][^"']*stylesheet[^"']*["'][^>]*>/gi)]
    .map((match) => attr(match[0], 'href'))
    .filter(Boolean);
}

function extractCsrfToken(html: string) {
  const meta = html.match(/<meta\b[^>]*name=["']csrf-token["'][^>]*>/i)?.[0] || '';
  return meta ? attr(meta, 'content') : '';
}

function extractScripts(html: string): LegacyScript[] {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)].map((match, index) => {
    const tag = match[0];
    return {
      id: attr(tag, 'id') || `legacy-inline-script-${index}`,
      src: attr(tag, 'src'),
      type: attr(tag, 'type'),
      content: match[2]
    };
  });
}

function statusTitle(status: number) {
  if (status === 404) return '没有找到这个页面';
  if (status >= 500) return '页面暂时不可用';
  return '页面加载异常';
}

function statusMessage(status: number, contentType?: string) {
  if (status === 404) return '它可能已经被移动，或者暂时不可访问。';
  if (status >= 500) return '后端服务返回了错误状态，请稍后再试。';
  if (contentType && !/html/i.test(contentType)) return '后端返回了非 HTML 内容，已停止按页面渲染。';
  return '后端没有返回可渲染的页面内容。';
}

function LegacyErrorState({ status, path, contentType }: LegacyErrorStateProps) {
  return (
    <main style={{ maxWidth: 720, margin: '10vh auto', padding: '0 24px', fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', color: '#f6eadb' }}>
      <div style={{ border: '1px solid rgba(255,255,255,.14)', borderRadius: 24, padding: 28, background: 'linear-gradient(135deg, rgba(38,24,52,.92), rgba(20,24,42,.92))' }}>
        <p style={{ margin: 0, color: '#c9a46a', fontSize: 14 }}>HTTP {status || 502}</p>
        <h1 style={{ margin: '10px 0 12px', fontSize: 28 }}>{statusTitle(status)}</h1>
        <p style={{ margin: 0, lineHeight: 1.7, color: 'rgba(246,234,219,.82)' }}>{statusMessage(status, contentType)}</p>
        <p style={{ margin: '18px 0 0', fontSize: 13, color: 'rgba(246,234,219,.54)', wordBreak: 'break-all' }}>{path}</p>
      </div>
    </main>
  );
}

function uniqueScriptsInOriginalOrder(scripts: LegacyScript[]) {
  const seenExternalScripts = new Set<string>();
  const seenInlineScriptIds = new Set<string>();
  return scripts.filter((script) => {
    if (script.src) {
      const normalizedSrc = normalizeLegacyUrl(script.src, 'asset');
      if (seenExternalScripts.has(normalizedSrc)) return false;
      seenExternalScripts.add(normalizedSrc);
      return true;
    }
    if (!script.content.trim()) return false;
    if (script.id === 'app-bootstrap-data') return true;
    if (seenInlineScriptIds.has(script.id)) return false;
    seenInlineScriptIds.add(script.id);
    return true;
  });
}

export async function LegacyPage({ path, loginRedirect = '/login' }: LegacyPageProps) {
  const page = await backendGet(path);
  if (page.loginRequired) redirect(loginRedirect);
  if (page.status === 404) notFound();
  if (!page.ok || !page.html) {
    return <LegacyErrorState status={page.status} path={path} contentType={page.contentType} />;
  }

  const body = extractBody(page.html);
  const csrfToken = extractCsrfToken(page.html);
  const stylesheets = extractStylesheets(page.html).filter((value, index, array) => value && array.indexOf(value) === index);
  const scripts = uniqueScriptsInOriginalOrder(extractScripts(page.html));

  return (
    <>
      {csrfToken ? <meta name="csrf-token" content={csrfToken} /> : null}
      {stylesheets.map((href) => <link key={href} rel="stylesheet" href={normalizeLegacyUrl(href, 'asset')} />)}
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: trusted HTML rendered by the same legacy backend while preserving EJS parity. */}
      <div dangerouslySetInnerHTML={{ __html: body }} />
      {scripts.map((script) => {
        if (script.id === 'app-bootstrap-data') {
          return (
            // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted JSON bootstrap data emitted by the same legacy backend.
            <script id="app-bootstrap-data" key="app-bootstrap-data" type="application/json" dangerouslySetInnerHTML={{ __html: script.content }} />
          );
        }
        if (script.src) {
          const src = normalizeLegacyUrl(script.src, 'asset');
          return <Script id={script.id} key={src} src={src} strategy="afterInteractive" />;
        }
        return (
          // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted inline bootstrap/config scripts emitted by the same legacy backend.
          <Script id={script.id} key={script.id} type={script.type || undefined} strategy="afterInteractive" dangerouslySetInnerHTML={{ __html: script.content }} />
        );
      })}
    </>
  );
}
