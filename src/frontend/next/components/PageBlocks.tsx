import type { ReactNode } from 'react';

export function PageHero({ eyebrow, title, lead, actions }: { eyebrow?: string; title: string; lead?: string; actions?: ReactNode }) {
  return (
    <section className="list-hero">
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h1>{title}</h1>
      {lead ? <p className="hero__lead">{lead}</p> : null}
      {actions ? <div className="hero__actions">{actions}</div> : null}
    </section>
  );
}

export function EmptyState({ title, children, actionHref, actionLabel }: { title: string; children?: ReactNode; actionHref?: string; actionLabel?: string }) {
  return (
    <article className="empty-state">
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
      {actionHref && actionLabel ? <a className="button" href={actionHref}>{actionLabel}</a> : null}
    </article>
  );
}

export function SimpleCard({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <article className="feature-card">
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
    </article>
  );
}
