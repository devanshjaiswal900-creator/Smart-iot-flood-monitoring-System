export const PREF_DEFAULTS = {
  analyticsRange: 15,
  historySort: 'newest',
  historyPageSize: 25,
  historyRange: 0,
  historyRisk: 'all',
  alertSort: 'newest',
  alertRisk: 'all',
  alertStatus: 'all',
  simSpeed: 1,
  autoLoop: false,
  storageIntervalSec: 10,
  retentionDays: 30,
};

const ALLOWED = {
  analyticsRange: [5, 15, 30, 60],
  historySort: ['newest', 'oldest'],
  historyPageSize: [10, 25, 50, 100],
  historyRange: [0, 5, 15, 30, 60],
  historyRisk: ['all', 'normal', 'warning', 'critical'],
  alertSort: ['newest', 'oldest'],
  alertRisk: ['all', 'normal', 'warning', 'critical'],
  alertStatus: ['all', 'active', 'acknowledged', 'resolved'],
  simSpeed: [1, 2, 5, 10],
  autoLoop: [true, false],
  storageIntervalSec: [5, 10, 30, 60],
  retentionDays: [7, 30, 90],
};

/** Returns the value when allowed, otherwise undefined. */
export function sanitizePref(key, value) {
  return ALLOWED[key]?.includes(value) ? value : undefined;
}

/** Merges stored prefs over the defaults, ignoring anything invalid. */
export function validatePrefs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = { ...PREF_DEFAULTS };
  for (const key of Object.keys(PREF_DEFAULTS)) {
    const v = sanitizePref(key, raw[key]);
    if (v !== undefined) out[key] = v;
  }
  return out;
}
