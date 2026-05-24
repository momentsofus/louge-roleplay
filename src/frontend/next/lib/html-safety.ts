const ENTITY_DECODERS: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  '#x27': "'",
  '#x2F': '/',
  '#x2f': '/',
};

export function decodeHtmlEntities(value = '') {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (entity, name: string) => {
    const normalized = name.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(ENTITY_DECODERS, normalized)) return ENTITY_DECODERS[normalized];
    if (normalized.startsWith('#x')) {
      const code = Number.parseInt(normalized.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
    }
    if (normalized.startsWith('#')) {
      const code = Number.parseInt(normalized.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
    }
    return entity;
  });
}

export function stripUnsafeHtmlBlocks(value = '') {
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ');
}

export function stripHtmlToText(value = '') {
  return decodeHtmlEntities(stripUnsafeHtmlBlocks(value).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function isUnsafeUrlScheme(value = '') {
  const normalized = value.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  return normalized.startsWith('javascript:') || normalized.startsWith('vbscript:') || normalized.startsWith('data:');
}
