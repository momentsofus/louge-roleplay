import { StatusPill } from '@/components/StatusPill';
import { fetchHealthz } from '@/lib/api';

const features = [
  ['角色空间', '创建、导入和管理 AI 角色，持续维护设定、标签、公开状态与角色资料。'],
  ['持续对话', '围绕角色展开长期会话，支持分支、重写、编辑、重新生成和上下文管理。'],
  ['流式体验', '聊天页保留流式渲染目标，后端由 Fastify 提供 NDJSON streaming。']
];

export default async function HomePage() {
  const health = await fetchHealthz();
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
          <StatusPill health={health} />
          <p className="eyebrow">Louge · Next.js Frontend</p>
          <h1>进入一个可持续生长的 AI 角色对话空间。</h1>
          <p className="hero__lead">
            楼阁正在迁移为 Next.js 前端与 Fastify API 后端的独立架构。页面体验由 Next.js 承载，账户、角色、聊天、上传和流式接口继续由 Fastify 提供。
          </p>
          <div className="hero__actions">
            <a className="button" href="/characters/public">浏览公开角色</a>
            <a className="button button--ghost" href="/login">进入账号</a>
          </div>
        </div>
        <div className="hero__panel" aria-label="架构预览">
          <div className="panel-card">
            <span>Frontend</span>
            <strong>Next.js :3218</strong>
            <p>页面、路由、React 组件、交互体验</p>
          </div>
          <div className="panel-line" />
          <div className="panel-card panel-card--accent">
            <span>Backend</span>
            <strong>Fastify :3217</strong>
            <p>API、Session、Redis、MySQL、NDJSON 流式聊天</p>
          </div>
        </div>
      </section>

      <section className="feature-grid">
        {features.map(([title, text]) => (
          <article className="feature-card" key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
