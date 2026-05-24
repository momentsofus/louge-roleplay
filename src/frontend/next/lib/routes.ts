export function appPath(path: string) {
  if (!path) return '/';
  if (path.startsWith('data:') || path.startsWith('mailto:') || path.startsWith('tel:')) return path;
  if (/^https?:\/\//i.test(path)) {
    try {
      const parsed = new URL(path);
      return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
    } catch (_) {
      return '/';
    }
  }
  return path.startsWith('/') ? path : `/${path}`;
}

export function legacyAction(path: string) {
  const normalizedPath = appPath(path);
  if (normalizedPath.startsWith('data:') || normalizedPath.startsWith('mailto:') || normalizedPath.startsWith('tel:')) return normalizedPath;
  return `/legacy${normalizedPath}`;
}

export const backendAction = legacyAction;
