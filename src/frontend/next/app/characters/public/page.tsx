import { SiteChrome } from '@/components/SiteChrome';
import { proxyToLegacyBackend } from '@/lib/legacy';

export const metadata = { title: '公开角色 - 楼阁' };

type Character = {
  id: number;
  name: string;
  summary?: string;
  description?: string;
  tags?: string[] | string;
  creator_username?: string;
  like_count?: number;
  comment_count?: number;
  usage_count?: number;
};

function extractCharacters(html: string): Character[] {
  const names = [...html.matchAll(/<h[23][^>]*>\s*<a[^>]*href="\/characters\/public\/(\d+)"[^>]*>(.*?)<\/a>/gis)]
    .map((match) => ({ id: Number(match[1]), name: match[2].replace(/<[^>]+>/g, '').trim() }))
    .filter((item) => item.id && item.name);
  const unique = new Map<number, Character>();
  for (const item of names) unique.set(item.id, item);
  return [...unique.values()].slice(0, 24);
}

export default async function PublicCharactersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach((item) => query.append(key, item));
    else if (value) query.set(key, value);
  }
  const response = await proxyToLegacyBackend(new Request(`https://aicafe.momentsofus.cn/characters/public?${query.toString()}`), `/characters/public`);
  const html = await response.text();
  const characters = extractCharacters(html);

  return (
    <SiteChrome>
      <section className="list-hero">
        <p className="eyebrow">公开角色</p>
        <h1>看看大家正在创造谁。</h1>
        <p className="hero__lead">从温柔陪伴到长篇剧情，挑一个合眼缘的角色，开始你的第一句话。</p>
        <form className="search-card" action="/characters/public" method="GET">
          <input name="q" placeholder="搜索角色、标签或关键词" defaultValue={typeof params.q === 'string' ? params.q : ''} />
          <button className="button" type="submit">搜索</button>
        </form>
      </section>
      <section className="character-grid">
        {characters.length ? characters.map((character) => (
          <a className="character-card" href={`/characters/public/${character.id}`} key={character.id}>
            <span>角色</span>
            <h2>{character.name}</h2>
            <p>查看设定，阅读评论，或开始一段新的对话。</p>
          </a>
        )) : (
          <article className="feature-card">
            <h2>暂时没有找到角色</h2>
            <p>换一个关键词试试看，或者先创建自己的角色。</p>
          </article>
        )}
      </section>
    </SiteChrome>
  );
}
