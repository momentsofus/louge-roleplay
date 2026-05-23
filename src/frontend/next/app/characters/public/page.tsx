import { SiteChrome } from '@/components/SiteChrome';
import { assetUrl, backendAction, fetchBackendHtml } from '@/lib/backend';
import { parsePublicCharacters } from '@/lib/scrape';

export const dynamic = 'force-dynamic';
export const metadata = { title: '公开角色 - 楼阁' };

const sortOptions = [['heat', '综合热度'], ['likes', '点赞最多'], ['comments', '评论最多'], ['usage', '使用最多'], ['newest', '最新优先'], ['oldest', '最早优先'], ['random', '随机看看']];

function pageHref(page: number, searchParams: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) params.set(key, value[0] || '');
    else if (value) params.set(key, value);
  }
  params.set('page', String(page));
  return `/characters/public?${params.toString()}`;
}

export default async function PublicCharactersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) query.set(key, value[0] || '');
    else if (value) query.set(key, value);
  }
  const data = parsePublicCharacters(await fetchBackendHtml(`/characters/public${query.size ? `?${query}` : ''}`));
  const currentSort = String(params.sort || 'heat');
  return (
    <SiteChrome>
      <section className="list-hero">
        <p className="eyebrow">公开角色</p>
        <h1>遇见别人写下的角色。</h1>
        <p className="hero__lead">按名字、简介和标签筛选，找到适合开聊的人设。成人内容默认隐藏。</p>
        <div className="public-hero-meta"><span><strong>{data.pagination.total}</strong> 个公开角色</span><span>每页 <strong>{data.pagination.pageSize}</strong> 个</span><span>第 <strong>{data.pagination.page}</strong> / <strong>{data.pagination.totalPages}</strong> 页</span></div>
      </section>
      <form className="form-card public-filter-next" method="GET" action="/characters/public">
        <input name="q" maxLength={80} defaultValue={String(params.q || '')} placeholder="搜索角色名、简介或创建者" />
        <input name="tags" maxLength={160} defaultValue={String(params.tags || params.tag || '')} placeholder="标签，比如：治愈、奇幻" list="tag-options" />
        <datalist id="tag-options">{data.tags.map((tag) => <option value={tag.name} key={tag.name} />)}</datalist>
        <select name="tagMode" defaultValue={String(params.tagMode || 'or')}><option value="or">包含任一标签</option><option value="and">包含全部标签</option></select>
        <select name="sort" defaultValue={currentSort}>{sortOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>
        <select name="pageSize" defaultValue={String(params.pageSize || data.pagination.pageSize)}>{[12, 24, 36, 48].map((size) => <option value={size} key={size}>{size} 个</option>)}</select>
        <button className="button" type="submit">筛选</button>
        <a className="button button--ghost" href="/characters/public">清空</a>
      </form>
      {data.tags.length ? <div className="tag-list tag-list--suggestions">{data.tags.slice(0, 24).map((tag) => <a className="tag-chip" href={`/characters/public?tags=${encodeURIComponent(tag.name)}`} key={tag.name}>#{tag.name}{tag.usageCount ? ` ${tag.usageCount}` : ''}</a>)}</div> : null}
      {data.characters.length ? <section className="character-grid character-grid--public">{data.characters.map((character) => <article className="character-card public-card-next" key={character.id}>{character.avatarImagePath ? <img className="card-avatar" src={assetUrl(character.avatarImagePath)} alt={character.name} /> : null}<span>{character.isNsfw ? '默认隐藏' : '公开角色'}</span><h2><a href={`/characters/public/${character.id}`}>{character.name}</a></h2><p>{character.summary}</p>{character.tags.length ? <div className="tag-list">{character.tags.map((tag) => <a className="tag-chip" href={`/characters/public?tags=${encodeURIComponent(tag)}`} key={tag}>#{tag}</a>)}</div> : null}<div className="public-character-stats"><span>热度 <strong>{character.stats.heat}</strong></span><span>赞 <strong>{character.stats.likes}</strong></span><span>评论 <strong>{character.stats.comments}</strong></span><span>使用 <strong>{character.stats.usage}</strong></span></div><div className="card-actions"><a className="button button--small" href={`/characters/public/${character.id}`}>查看详情</a><form method="POST" action={backendAction(`/characters/public/${character.id}/like`)}><button className="button button--ghost button--small" type="submit">点赞</button></form></div></article>)}</section> : <section className="empty-card"><h2>没有找到公开角色</h2><p>换个关键词试试，或者创建一个新的公开角色。</p><a className="button" href="/characters/new">创建角色</a></section>}
      {data.pagination.totalPages > 1 ? <nav className="public-pagination">{data.pagination.hasPrev ? <a className="button button--ghost" href={pageHref(data.pagination.page - 1, params)}>上一页</a> : <span className="button button--ghost is-disabled">上一页</span>}<span>第 {data.pagination.page} / {data.pagination.totalPages} 页</span>{data.pagination.hasNext ? <a className="button button--ghost" href={pageHref(data.pagination.page + 1, params)}>下一页</a> : <span className="button button--ghost is-disabled">下一页</span>}</nav> : null}
    </SiteChrome>
  );
}
