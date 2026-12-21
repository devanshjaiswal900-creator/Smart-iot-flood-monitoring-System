/**
 * Safe localStorage wrapper.
 *  - every call is wrapped: a missing, blocked or full localStorage never throws
 *  - values are stored in a versioned envelope { v, savedAt, data }
 *  - corrupt / outdated entries are discarded and reported, never crash the app
 *  - createWriter() debounces writes and skips writes when nothing changed
 */
const PREFIX = 'floodmon.';
export const STORAGE_VERSION = 2;

function ls() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // access itself can throw (blocked cookies / privacy mode)
  }
}

export function storageAvailable() {
  const s = ls();
  if (!s) return false;
  try {
    const k = `${PREFIX}__probe`;
    s.setItem(k, '1');
    s.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

/** Returns { status: 'ok' | 'missing' | 'corrupt' | 'unavailable', data, savedAt }. */
export function loadItem(name, validate) {
  const s = ls();
  if (!s) return { status: 'unavailable', data: null };
  let raw;
  try {
    raw = s.getItem(PREFIX + name);
  } catch {
    return { status: 'unavailable', data: null };
  }
  if (raw == null) return { status: 'missing', data: null };
  try {
    const env = JSON.parse(raw);
    if (!env || env.v !== STORAGE_VERSION || !('data' in env)) throw new Error('bad envelope');
    const data = validate ? validate(env.data) : env.data;
    if (data == null) throw new Error('invalid data');
    return { status: 'ok', data, savedAt: env.savedAt };
  } catch {
    try { s.removeItem(PREFIX + name); } catch { /* ignore */ }
    return { status: 'corrupt', data: null };
  }
}

/** Returns { ok: true } or { ok: false, error: 'quota' | 'unavailable' }. */
export function saveItem(name, data) {
  const s = ls();
  if (!s) return { ok: false, error: 'unavailable' };
  try {
    s.setItem(PREFIX + name, JSON.stringify({ v: STORAGE_VERSION, savedAt: Date.now(), data }));
    return { ok: true };
  } catch (e) {
    const quota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014 || /quota/i.test(String(e.message)));
    return { ok: false, error: quota ? 'quota' : 'unavailable' };
  }
}

export function removeItem(name) {
  try { ls()?.removeItem(PREFIX + name); } catch { /* ignore */ }
}

/** Reads an old (pre-Phase-4) key once, for migration. */
export function readLegacy(key) {
  try {
    const raw = ls()?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function removeLegacy(key) {
  try { ls()?.removeItem(key); } catch { /* ignore */ }
}

/**
 * Debounced writer. markDirty() schedules one write after `delay` ms (further
 * calls inside that window are merged). The write is skipped when the
 * serialised data equals what was written last, so unchanged state never
 * touches storage.
 */
export function createWriter({ name, getData, delay = 1000, onResult, onQuota }) {
  let timer = null;
  let dirty = false;
  let lastRaw = null;
  let disabled = false;
  const stats = { writes: 0, skipped: 0 };

  const write = () => {
    timer = null;
    if (!dirty || disabled) return;
    dirty = false;
    let data = getData();
    let raw = JSON.stringify(data);
    if (raw === lastRaw) {
      stats.skipped += 1;
      return;
    }
    let res = saveItem(name, data);
    for (let i = 0; i < 6 && !res.ok && res.error === 'quota' && onQuota; i += 1) {
      data = onQuota();
      raw = JSON.stringify(data);
      res = saveItem(name, data);
    }
    if (res.ok) {
      lastRaw = raw;
      stats.writes += 1;
    } else if (res.error === 'unavailable') {
      disabled = true; // stop retrying; data stays in memory
    }
    onResult?.(res, name);
  };

  return {
    stats,
    markDirty() {
      if (disabled) return;
      dirty = true;
      if (!timer) timer = setTimeout(write, delay);
    },
    flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      write();
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
      dirty = false;
    },
  };
}
