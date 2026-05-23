import type { Healthz } from '@/lib/api';

export function StatusPill({ health }: { health: Healthz | null }) {
  const ok = Boolean(health?.ok);
  return (
    <div className={`status-pill ${ok ? 'status-pill--ok' : 'status-pill--warn'}`}>
      <span className="status-pill__dot" />
      <span>{ok ? '服务在线' : '服务检查中'}</span>
      {health ? <small>Fastify · {health.dbType} · {health.redisMode}</small> : null}
    </div>
  );
}
