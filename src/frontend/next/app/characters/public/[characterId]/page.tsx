import { SiteChrome } from '@/components/SiteChrome';
import { assetUrl, backendAction, fetchBackendHtml } from '@/lib/backend';
import { parsePublicCharacterDetail } from '@/lib/scrape';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ characterId: string }> }) {
  const { characterId } = await params;
  const character = parsePublicCharacterDetail(await fetchBackendHtml(`/characters/public/${characterId}`), characterId);
  return { title: `${character?.name || '公开角色'} - 楼阁` };
}

export default async function PublicCharacterDetailPage({ params }: { params: Promise<{ characterId: string }> }) {
  const { characterId } = await params;
  const character = parsePublicCharacterDetail(await fetchBackendHtml(`/characters/public/${characterId}`), characterId);
  if (!character) {
    return <SiteChrome><section className="empty-card detail-empty"><h1>角色暂时不可查看</h1><p>这个角色可能已隐藏，或需要登录后调整显示偏好。</p><a className="button" href="/characters/public">返回公开角色</a></section></SiteChrome>;
  }
  return (
    <SiteChrome>
      <section className="character-detail-next">
        <div className="detail-main-card">
          <a className="button button--ghost button--small" href="/characters/public">返回公开角色</a>
          <div className="detail-title-row">
            {character.avatarImagePath ? <img className="detail-avatar" src={assetUrl(character.avatarImagePath)} alt={character.name} /> : <div className="detail-avatar detail-avatar--letter">{character.name.slice(0, 1)}</div>}
            <div><p className="eyebrow">角色详情</p><h1>{character.name}</h1></div>
          </div>
          <p className="public-character-detail-summary">{character.summary}</p>
          {character.tags.length ? <div className="tag-list">{character.tags.map((tag) => <a className="tag-chip" href={`/characters/public?tags=${encodeURIComponent(tag)}`} key={tag}>#{tag}</a>)}</div> : null}
          {character.isNsfw ? <p className="safe-note safe-note--warning">这个角色含成人内容，默认不会出现在公开列表里。</p> : null}
          <p className="safe-note">这里展示角色名、简介和评论；完整设定仍保留在角色卡里。</p>
        </div>
        <aside className="detail-side-card">
          <form method="POST" action={backendAction(`/conversations/start/${character.id}`)}><button className="button" type="submit">开启新对话</button></form>
          <form method="POST" action={backendAction(`/characters/public/${character.id}/like`)}><button className="button button--ghost" type="submit">点赞</button></form>
          <a className="form-note" href="/login">登录后可聊天、点赞和评论</a>
        </aside>
      </section>
      <section className="comments-panel">
        <div><p className="eyebrow">评论</p><h2>最新评论</h2></div>
        <form method="POST" action={backendAction(`/characters/public/${character.id}/comments`)} className="comment-form-next"><input name="commentBody" maxLength={500} placeholder="写一句评论，最多 500 字" /><button className="button button--small" type="submit">评论</button></form>
        <div className="comment-list-next">{character.comments.length ? character.comments.map((comment, index) => <article className="comment-item-next" key={`${comment.username}-${index}`}><strong>{comment.username}</strong><span>{comment.body}</span></article>) : <p className="form-note">还没有评论，来写第一句吧。</p>}</div>
      </section>
    </SiteChrome>
  );
}
