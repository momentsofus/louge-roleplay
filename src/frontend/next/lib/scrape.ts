export type PublicCharacterCard = {
  id: string;
  name: string;
  summary: string;
  avatarImagePath?: string;
  tags: string[];
  stats: { heat: string; likes: string; comments: string; usage: string };
  createdAt?: string;
  isNsfw: boolean;
};

export type PaginationInfo = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
};

export type TagOption = { name: string; usageCount?: string };

export type PublicCharactersData = {
  characters: PublicCharacterCard[];
  pagination: PaginationInfo;
  tags: TagOption[];
  showNsfw: boolean;
};

export type PublicCharacterDetail = {
  id: string;
  name: string;
  summary: string;
  avatarImagePath?: string;
  tags: string[];
  isNsfw: boolean;
  comments: Array<{ username: string; body: string }>;
};

export type CharacterFormData = {
  id?: string;
  mode: 'create' | 'edit';
  name: string;
  summary: string;
  role: string;
  traitDescription: string;
  currentScene: string;
  currentBackground: string;
  tagsText: string;
  visibility: 'public' | 'private';
  isNsfw: boolean;
  avatarImagePath?: string;
  backgroundImagePath?: string;
  firstMessage: string;
  extraItems: Array<{ key: string; value: string; isEnabled: boolean }>;
};

function decodeEntities(value: string) {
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

function stripTags(value: string) {
  return decodeEntities(value.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function attr(html: string, name: string) {
  const match = html.match(new RegExp(`${name}=["']([^"']*)["']`, 'i'));
  return match ? decodeEntities(match[1]) : '';
}

function selectedValue(html: string, selectId: string, fallback = '') {
  const select = html.match(new RegExp(`<select[^>]+id=["']${selectId}["'][\\s\\S]*?<\\/select>`, 'i'))?.[0] || '';
  const selected = select.match(/<option[^>]+value=["']([^"']*)["'][^>]*selected[^>]*>/i)?.[1];
  return decodeEntities(selected || fallback);
}

function inputValue(html: string, id: string) {
  const input = html.match(new RegExp(`<input[^>]+id=["']${id}["'][^>]*>`, 'i'))?.[0] || '';
  return attr(input, 'value');
}

function textareaValue(html: string, id: string) {
  const match = html.match(new RegExp(`<textarea[^>]+id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/textarea>`, 'i'));
  return decodeEntities(match?.[1] || '');
}

function blocks(html: string, className: string) {
  const result: string[] = [];
  const marker = new RegExp(`<([a-z0-9]+)[^>]*class=["'][^"']*${className}[^"']*["'][^>]*>`, 'ig');
  let match = marker.exec(html);
  while (match) {
    const tag = match[1];
    const start = match.index;
    const close = new RegExp(`<\\/${tag}>`, 'ig');
    close.lastIndex = marker.lastIndex;
    const end = close.exec(html);
    if (end) result.push(html.slice(start, end.index + end[0].length));
    match = marker.exec(html);
  }
  return result;
}

export function parsePublicCharacters(html: string | null): PublicCharactersData {
  if (!html) return { characters: [], pagination: { page: 1, pageSize: 12, total: 0, totalPages: 1, hasPrev: false, hasNext: false }, tags: [], showNsfw: false };
  const metaNumbers = [...html.matchAll(/<strong>(\d+)<\/strong>/g)].map((m) => Number(m[1]));
  const pagination = {
    total: metaNumbers[0] || 0,
    pageSize: metaNumbers[1] || 12,
    page: metaNumbers[2] || 1,
    totalPages: metaNumbers[3] || 1,
    hasPrev: html.includes('page=') && html.includes('上一页') && !html.includes('is-disabled">上一页'),
    hasNext: html.includes('page=') && html.includes('下一页') && !html.includes('is-disabled">下一页')
  };
  const tags = [...html.matchAll(/data-tag-suggestion=["']([^"']+)["'][^>]*>[\s\S]*?(?:<span>(\d+)<\/span>)?/g)].map((m) => ({ name: decodeEntities(m[1]), usageCount: m[2] }));
  const characters = blocks(html, 'public-character-card').map((card) => {
    const href = card.match(/href=["']\/characters\/public\/(\d+)["']/)?.[1] || '';
    const name = stripTags(card.match(/<h2>[\s\S]*?<\/h2>/i)?.[0] || '未命名角色');
    const summary = stripTags(card.match(/<p[^>]*public-character-summary[^>]*>[\s\S]*?<\/p>/i)?.[0] || '这个角色还没有写简介。');
    const avatarImagePath = card.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
    const tagList = [...card.matchAll(/class=["']tag-chip["'][^>]*>#([^<]+)/g)].map((m) => decodeEntities(m[1]));
    const statNumbers = [...card.matchAll(/<strong>(\d+)<\/strong>/g)].map((m) => m[1]);
    const meta = [...card.matchAll(/class=["']meta-pill[^"']*["']>([^<]+)<\/span>/g)].map((m) => decodeEntities(m[1]));
    return {
      id: href,
      name,
      summary,
      avatarImagePath,
      tags: tagList,
      stats: { heat: statNumbers[0] || '0', likes: statNumbers[1] || '0', comments: statNumbers[2] || '0', usage: statNumbers[3] || '0' },
      isNsfw: meta.includes('NSFW'),
      createdAt: meta.find((item) => item !== '公开' && item !== 'NSFW')
    };
  }).filter((item) => item.id);
  return { characters, pagination, tags, showNsfw: html.includes('NSFW：<strong>已显示') };
}

export function parsePublicCharacterDetail(html: string | null, id: string): PublicCharacterDetail | null {
  if (!html || html.includes('角色不存在或暂时不可公开查看')) return null;
  const hero = html.match(/<section[^>]*public-character-detail-hero[\s\S]*?<\/section>/i)?.[0] || html;
  const name = stripTags(hero.match(/<h1>[\s\S]*?<\/h1>/i)?.[0] || '公开角色');
  const summary = stripTags(hero.match(/<p[^>]*public-character-detail-summary[^>]*>[\s\S]*?<\/p>/i)?.[0] || '这个角色还没有写简介。');
  const avatarImagePath = hero.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
  const tags = [...hero.matchAll(/class=["']tag-chip["'][^>]*>#([^<]+)/g)].map((m) => decodeEntities(m[1]));
  const comments = blocks(html, 'public-comment-item').map((item) => ({
    username: stripTags(item.match(/<strong>[\s\S]*?<\/strong>/i)?.[0] || '匿名'),
    body: stripTags(item.match(/<span>[\s\S]*?<\/span>/i)?.[0] || '')
  })).filter((comment) => comment.body);
  return { id, name, summary, avatarImagePath, tags, isNsfw: html.includes('public-character-safe-note--nsfw'), comments };
}

export function parseCharacterForm(html: string | null, mode: 'create' | 'edit', id?: string): CharacterFormData {
  const extraItems = blocks(html || '', 'prompt-item').map((item) => ({
    key: attr(item.match(/name=["']extraPromptItemKey["'][^>]*>/i)?.[0] || '', 'value'),
    value: decodeEntities(item.match(/name=["']extraPromptItemValue["'][^>]*>([\s\S]*?)<\/textarea>/i)?.[1] || ''),
    isEnabled: selectedValue(item, '', '1') !== '0'
  }));
  return {
    id,
    mode,
    name: inputValue(html || '', 'name'),
    summary: textareaValue(html || '', 'summary'),
    role: textareaValue(html || '', 'role'),
    traitDescription: textareaValue(html || '', 'traitDescription'),
    currentScene: textareaValue(html || '', 'currentScene'),
    currentBackground: textareaValue(html || '', 'currentBackground'),
    tagsText: inputValue(html || '', 'tags'),
    visibility: selectedValue(html || '', 'visibility', 'public') === 'private' ? 'private' : 'public',
    isNsfw: selectedValue(html || '', 'isNsfw', '0') === '1',
    avatarImagePath: html?.match(/upload-preview--avatar[\s\S]*?<img[^>]+src=["']([^"']+)["']/i)?.[1],
    backgroundImagePath: html?.match(/upload-preview--background[\s\S]*?<img[^>]+src=["']([^"']+)["']/i)?.[1],
    firstMessage: textareaValue(html || '', 'firstMessage'),
    extraItems
  };
}
