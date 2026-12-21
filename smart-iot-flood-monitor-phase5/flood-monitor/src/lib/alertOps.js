/** Applies AlertEngine operations to the alert list (newest first, max 300). */
export function applyOps(alerts, ops) {
  let next = alerts;
  for (const op of ops) {
    if (op.type === 'create') next = [op.alert, ...next];
    if (op.type === 'resolve') {
      next = next.map((a) => (a.id === op.id && !a.resolvedAt ? { ...a, resolvedAt: op.ts } : a));
    }
    if (op.type === 'reopen') {
      next = next.map((a) => (a.id === op.id ? { ...a, resolvedAt: null, acknowledged: false, repeats: (a.repeats || 0) + 1, lastSeen: op.ts } : a));
    }
  }
  return next.slice(0, 300);
}

const SEVERITIES = ['info', 'watch', 'warning', 'critical'];

/** Cleans alerts read from storage; alerts left active by a closed session are closed. */
export function validateAlerts(raw) {
  if (!Array.isArray(raw)) return null;
  const out = raw
    .filter((a) => a && typeof a.id === 'string' && typeof a.ts === 'number' && SEVERITIES.includes(a.severity)
      && typeof a.title === 'string' && typeof a.message === 'string')
    .map((a) => ({ ...a, acknowledged: a.acknowledged === true, repeats: Number.isFinite(a.repeats) ? a.repeats : 0 }));
  if (raw.length > 0 && out.length < raw.length / 2) return null;
  return out.slice(0, 300);
}

export function closeStaleAlerts(alerts, nowMs) {
  return alerts.map((a) => (a.resolvedAt ? a : { ...a, resolvedAt: nowMs, resolvedNote: 'Session ended' }));
}
