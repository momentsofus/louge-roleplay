const highlights = [
  ['写下你的角色', '从姓名、外貌、性格到关系设定，把脑海里的人物安放进一座只属于你的楼阁。'],
  ['延续每段故事', '对话不会停在一次问答里。你可以回到旧场景，继续推进关系、剧情和选择。'],
  ['分享心动设定', '公开喜欢的角色，让更多人遇见他们；也可以收藏别人创造的灵感。']
];

export default function HomePage() {
  return (
    <main className="page-shell">
      <nav className="topbar">
        <a className="brand" href="/">
          <span className="brand__mark">楼</span>
          <span>楼阁</span>
        </a>
        <div className="topbar__links">
          <a href="/characters/public">公开角色</a>
          <a href="/login">登录</a>
          <a className="button button--small" href="/register">注册</a>
        </div>
      </nav>

      <section className="hero">
        <div className="hero__content">
          <p className="eyebrow">沉浸式 AI 角色对话空间</p>
          <h1>把想象中的人，留在一座会回应你的楼阁里。</h1>
          <p className="hero__lead">
            创建角色、编织关系、延续故事。无论是温柔陪伴、剧情扮演，还是一个只想慢慢展开的世界，都可以从这里开始。
          </p>
          <div className="hero__actions">
            <a className="button" href="/characters/public">看看大家的角色</a>
            <a className="button button--ghost" href="/characters/new">创建我的角色</a>
          </div>
        </div>
        <div className="hero__panel" aria-label="楼阁预览">
          <div className="quote-card">
            <span>今日灵感</span>
            <p>“门后亮着一盏灯。你推开它，故事就醒了。”</p>
          </div>
          <div className="panel-line" />
          <div className="quote-card quote-card--accent">
            <span>适合在这里</span>
            <p>写角色、聊剧情、收藏设定，也给某个虚构的人留一段漫长的相遇。</p>
          </div>
        </div>
      </section>

      <section className="feature-grid">
        {highlights.map(([title, text]) => (
          <article className="feature-card" key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
