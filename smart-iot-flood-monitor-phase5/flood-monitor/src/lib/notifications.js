import { SEVERITY } from './constants';

export const NOTIFICATION_LIMIT = 100;

/** In-app notification built from a Phase 3 flood alert. */
export function makeNotification(alert) {
  return {
    id: `N-${alert.id}`,
    alertId: alert.id,
    ts: alert.ts,
    severity: alert.severity,
    kind: alert.kind || alert.key,
    risk: alert.risk ?? null,
    title: alert.title,
    message: alert.message,
    details: alert.details || '',
    pct: alert.pct ?? null,
    waterCm: alert.waterCm ?? null,
    rain: alert.rain ?? null,
    flow: alert.flow ?? null,
    read: false,
    repeats: 0,
  };
}

/** Turns AlertEngine operations into notification changes. */
export function applyNotificationOps(list, ops) {
  let next = list;
  for (const op of ops) {
    if (op.type === 'create') next = [makeNotification(op.alert), ...next];
    // an alert re-opened inside the cooldown makes its existing notification unread again
    if (op.type === 'reopen') {
      next = next.map((n) => (n.alertId === op.id ? { ...n, read: false, repeats: (n.repeats || 0) + 1 } : n));
    }
  }
  return next.length > NOTIFICATION_LIMIT ? next.slice(0, NOTIFICATION_LIMIT) : next;
}

export function validateNotifications(raw) {
  if (!Array.isArray(raw)) return null;
  const out = raw
    .filter((n) => n && typeof n.id === 'string' && typeof n.alertId === 'string' && typeof n.ts === 'number'
      && SEVERITY[n.severity] && typeof n.title === 'string' && typeof n.message === 'string')
    .map((n) => ({ ...n, read: n.read === true, repeats: Number.isFinite(n.repeats) ? n.repeats : 0 }));
  if (raw.length > 0 && out.length < raw.length / 2) return null;
  return out.slice(0, NOTIFICATION_LIMIT);
}

export const unreadCount = (list) => list.reduce((n, x) => n + (x.read ? 0 : 1), 0);
