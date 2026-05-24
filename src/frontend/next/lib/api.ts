export const API_BASE = process.env.BACKEND_API_BASE || process.env.NEXT_PUBLIC_API_BASE || 'http://127.0.0.1:3217';
export const API_ORIGIN = new URL(API_BASE).origin;

export type Healthz = {
  ok: boolean;
  app: string;
  version: string;
  time: string;
  dbType: string;
  redisMode: string;
  services: {
    database: string;
    redis: string;
  };
};

export async function fetchHealthz(): Promise<Healthz | null> {
  try {
    const response = await fetch(`${API_BASE}/healthz`, {
      cache: 'no-store',
      headers: { accept: 'application/json' }
    });
    if (!response.ok) return null;
    return (await response.json()) as Healthz;
  } catch (_) {
    return null;
  }
}
