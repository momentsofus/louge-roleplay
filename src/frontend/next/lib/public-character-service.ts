import { API_BASE } from './api';
import { assetUrl } from './backend';
import type { PublicCharacterCard, PublicCharacterDetail, PublicCharactersData } from './scrape';

type MaybeRecord = Record<string, unknown>;

function asRecord(value: unknown): MaybeRecord {
  return value && typeof value === 'object' ? value as MaybeRecord : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown, fallback = '') {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function asNumber(value: unknown, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function getPagination(source: MaybeRecord, page: number, pageSize: number) {
  const pagination = asRecord(source.pagination);
  const total = asNumber(pagination.total ?? source.total, 0);
  const currentPage = asNumber(pagination.page ?? source.page, page);
  const currentPageSize = asNumber(pagination.pageSize ?? source.pageSize, pageSize);
  const totalPages = Math.max(1, asNumber(pagination.totalPages ?? Math.ceil(total / Math.max(1, currentPageSize)), 1));
  return {
    page: currentPage,
    pageSize: currentPageSize,
    total,
    totalPages,
    hasPrev: Boolean(pagination.hasPrev ?? currentPage > 1),
    hasNext: Boolean(pagination.hasNext ?? currentPage < totalPages)
  };
}

function normalizeTags(raw: unknown): Array<{ name: string; usageCount?: string }> {
  return asArray(raw).map((item) => {
    if (typeof item === 'string') return { name: item };
    const record = asRecord(item);
    const name = asString(record.name ?? record.tag ?? record.label);
    return name ? { name, usageCount: record.usageCount === undefined ? undefined : asString(record.usageCount) } : null;
  }).filter(Boolean) as Array<{ name: string; usageCount?: string }>;
}

function normalizeCharacter(item: unknown): PublicCharacterCard | null {
  const record = asRecord(item);
  const id = asString(record.id ?? record.characterId ?? record.character_id);
  if (!id) return null;
  const name = asString(record.name ?? record.title, '未命名角色');
  const summary = asString(record.summary ?? record.description ?? record.role, '这个角色还没有写简介。');
  const avatarImagePath = asString(record.avatarImagePath ?? record.avatar_image_path ?? record.avatarUrl ?? record.avatar_url);
  const tags = normalizeTags(record.tags).map((tag) => tag.name);
  return {
    id,
    name,
    summary,
    avatarImagePath: avatarImagePath || undefined,
    tags,
    stats: {
      heat: asString(record.heatScore ?? record.heat_score ?? record.heat ?? record.popularity ?? 0),
      likes: asString(record.likeCount ?? record.like_count ?? record.likes ?? 0),
      comments: asString(record.commentCount ?? record.comment_count ?? record.comments ?? 0),
      usage: asString(record.usageCount ?? record.usage_count ?? record.uses ?? 0)
    },
    isNsfw: Boolean(record.isNsfw ?? record.is_nsfw),
    createdAt: asString(record.createdAt ?? record.created_at) || undefined
  };
}

async function fetchJson(path: string) {
  const response = await fetch(new URL(path, API_BASE), {
    cache: 'no-store',
    headers: { accept: 'application/json', 'accept-encoding': 'identity' }
  });
  if (!response.ok) return null;
  const text = await response.text().catch(() => '');
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch (_) {
    return null;
  }
}

export async function fetchPublicCharactersData(query: URLSearchParams): Promise<PublicCharactersData | null> {
  const page = asNumber(query.get('page'), 1);
  const pageSize = asNumber(query.get('pageSize'), 12);
  const data = await fetchJson(`/api/public/characters${query.size ? `?${query.toString()}` : ''}`);
  if (!data) return null;
  const record = asRecord(data);
  const list = asArray(record.characters ?? record.items ?? record.data).map(normalizeCharacter).filter(Boolean) as PublicCharacterCard[];
  return {
    characters: list,
    pagination: getPagination(record, page, pageSize),
    tags: normalizeTags(record.tags ?? record.availableTags),
    showNsfw: Boolean(record.showNsfw ?? record.includeNsfw)
  };
}

export async function fetchPublicCharacterDetailData(id: string): Promise<PublicCharacterDetail | null> {
  const data = await fetchJson(`/api/public/characters/${encodeURIComponent(id)}`);
  if (!data) return null;
  const record = asRecord(data);
  const character = normalizeCharacter(record.character ?? record);
  if (!character) return null;
  const comments = asArray(record.comments).map((item) => {
    const comment = asRecord(item);
    return {
      username: asString(comment.username ?? comment.userName ?? comment.nickname ?? '匿名'),
      body: asString(comment.body ?? comment.content ?? comment.comment)
    };
  }).filter((comment) => comment.body);
  return { ...character, avatarImagePath: character.avatarImagePath ? assetUrl(character.avatarImagePath) : undefined, comments };
}
