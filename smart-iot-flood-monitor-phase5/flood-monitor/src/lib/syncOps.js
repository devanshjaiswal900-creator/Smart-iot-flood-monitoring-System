/** Helpers for keeping memory, localStorage and Firestore in step. */

export const alertIdsFromOps = (ops) =>
  new Set(ops.flatMap((op) => (op.type === 'create' ? [op.alert.id] : op.id ? [op.id] : [])));

/** Notification ids touched by alert operations. */
export function noteIdsFromOps(ops, notifications) {
  const ids = new Set();
  for (const op of ops) {
    if (op.type === 'create') ids.add(`N-${op.alert.id}`);
    if (op.type === 'reopen') notifications.filter((n) => n.alertId === op.id).forEach((n) => ids.add(n.id));
  }
  return ids;
}

/** Marks items as changed now (`_u` = last update, used to resolve conflicts between tabs/devices). */
export const stamp = (list, ids, now, extra = {}) => (ids.size ? list.map((x) => (ids.has(x.id) ? { ...x, _u: now, ...extra } : x)) : list);

/** Merge readings from two sources by id, oldest first, keeping the newest `limit`. */
export function mergeReadings(a, b, limit) {
  const map = new Map();
  for (const r of a) map.set(r.id, r);
  for (const r of b) if (!map.has(r.id)) map.set(r.id, r);
  const out = [...map.values()].sort((x, y) => x.t - y.t);
  return out.length > limit ? out.slice(out.length - limit) : out;
}

/**
 * Merge alerts / notifications by id. The copy with the newer `_u` wins.
 * Result is newest first. `onlyRemoteIds` receives ids that came only from `remote`.
 */
export function mergeVersioned(local, remote, limit) {
  const map = new Map(local.map((x) => [x.id, x]));
  const changed = [];
  for (const r of remote) {
    const l = map.get(r.id);
    if (!l || (r._u ?? 0) > (l._u ?? 0)) {
      map.set(r.id, r);
      changed.push(r.id);
    }
  }
  const out = [...map.values()].sort((x, y) => y.ts - x.ts);
  return { list: out.length > limit ? out.slice(0, limit) : out, changed };
}
