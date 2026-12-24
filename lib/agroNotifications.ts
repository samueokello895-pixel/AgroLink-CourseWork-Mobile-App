// lib/agroNotifications.ts
const API_BASE = 'https://communitybuzzspace.com';
const ENDPOINT = `${API_BASE}/agronotifications.php`;

export type AgroNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  screen: string;
  screen_id: string | null;
  data: Record<string, unknown> | null;
  is_read: 0 | 1;
  read_at: string | null;
  created_at: string;
};

export async function fetchNotifications(
  userId: string,
  opts: { unreadOnly?: boolean; limit?: number; offset?: number } = {}
): Promise<{ items: AgroNotification[]; unreadCount: number }> {
  const params = new URLSearchParams({ user_id: userId });
  if (opts.unreadOnly) params.set('unread', '1');
  if (opts.limit)      params.set('limit', String(opts.limit));
  if (opts.offset)     params.set('offset', String(opts.offset));

  const res = await fetch(`${ENDPOINT}?${params.toString()}`);
  const json = await res.json();
  if (!json?.success) throw new Error(json?.message ?? 'Failed to load notifications');

  return {
    items: json.items as AgroNotification[],
    unreadCount: json.unread_count as number,
  };
}

export async function markAllRead(userId: string): Promise<number> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'mark_all_read', user_id: userId }),
  });
  const json = await res.json();
  return json?.affected ?? 0;
}

export async function markRead(userId: string, ids: string[]): Promise<number> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'mark_read', user_id: userId, ids }),
  });
  const json = await res.json();
  return json?.affected ?? 0;
}