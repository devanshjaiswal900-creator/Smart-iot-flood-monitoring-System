/**
 * In-memory stand-in for the parts of the Firebase v10 modular SDK that this project uses.
 * It mimics the behaviours that matter for the app:
 *  - snapshots carry metadata.fromCache / hasPendingWrites (a snapshot from the server proves connectivity)
 *  - local writes are visible immediately (latency compensation) and confirmed later
 *  - offline: writes stay pending and promises wait; reads come from the cache
 *  - security: requireAuth, denyWrites and a JS copy of firestore.rules validation
 *  - counters of documents read / written so cost behaviour can be asserted
 * It is NOT Firestore. The real connection is verified with the in-app "Test connection" button.
 */
export class Timestamp {
  constructor(ms) { this.ms = ms; }
  static fromMillis(ms) { return new Timestamp(ms); }
  static now() { return new Timestamp(Date.now()); }
  toMillis() { return this.ms; }
  toDate() { return new Date(this.ms); }
  valueOf() { return this.ms; }
}

const val = (x) => (x instanceof Timestamp ? x.ms : x);
const clone = (v) => {
  if (v instanceof Timestamp) return new Timestamp(v.ms);
  if (Array.isArray(v)) return v.map(clone);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]));
  return v;
};
const fire = (code, message) => Object.assign(new Error(message || code), { code });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** JS port of the checks in firestore.rules (keep in sync with that file). */
export function validateLikeRules(collection, d) {
  const has = (...k) => k.every((x) => x in d);
  const num = (x, lo, hi) => typeof x === 'number' && x >= lo && x <= hi;
  const str = (x, max) => typeof x === 'string' && x.length <= max;
  const ts = (x) => x instanceof Timestamp;
  if (collection === 'sensor_readings') {
    return has('t', 'waterLevelPct', 'rainfallMmH', 'flowMs', 'risk') && ts(d.t) && num(d.waterLevelPct, 0, 100) && num(d.rainfallMmH, 0, 500)
      && num(d.flowMs, 0, 20) && ['normal', 'warning', 'critical'].includes(d.risk) && Object.keys(d).length <= 20;
  }
  if (collection === 'alerts') {
    return has('t', 'severity', 'title', 'message') && ts(d.t) && ['info', 'watch', 'warning', 'critical'].includes(d.severity)
      && str(d.title, 200) && str(d.message, 1000) && Object.keys(d).length <= 30;
  }
  if (collection === 'notifications') {
    return has('t', 'title', 'message', 'read') && ts(d.t) && typeof d.read === 'boolean' && str(d.title, 200) && str(d.message, 1000) && Object.keys(d).length <= 30;
  }
  if (collection === 'system_settings') return Object.keys(d).length <= 12;
  return false;
}

export class FakeBackend {
  constructor({ persistKey = null } = {}) {
    this.docs = new Map();
    this.online = true;
    this.clients = new Set();
    this.users = new Map();
    this.rules = { requireAuth: true, denyWrites: false, anonymousEnabled: true, validate: true, failReads: null };
    this.stats = { docsRead: 0, docsWritten: 0, docsDeleted: 0 };
    this.persistKey = persistKey;
    if (persistKey && typeof localStorage !== 'undefined') this._restore();
  }

  _restore() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.persistKey) || '{}');
      const rev = (v) => (v && typeof v === 'object' ? (v.__ts !== undefined ? new Timestamp(v.__ts) : Array.isArray(v) ? v.map(rev) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rev(x)]))) : v);
      Object.entries(raw).forEach(([p, d]) => this.docs.set(p, rev(d)));
    } catch { /* ignore */ }
  }

  _save() {
    if (!this.persistKey || typeof localStorage === 'undefined') return;
    const enc = (v) => (v instanceof Timestamp ? { __ts: v.ms } : Array.isArray(v) ? v.map(enc) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v);
    localStorage.setItem(this.persistKey, JSON.stringify(Object.fromEntries([...this.docs].map(([p, d]) => [p, enc(d)]))));
  }

  setOnline(v) {
    this.online = v;
    this.clients.forEach((c) => c._onNetwork());
  }

  collection(name) {
    return [...this.docs].filter(([p]) => p.startsWith(`${name}/`)).map(([p, d]) => ({ id: p.slice(name.length + 1), ...d }));
  }

  count(name) { return this.collection(name).length; }
}

const applyOps = (map, ops) => {
  for (const op of ops) {
    if (op.type === 'delete') map.delete(op.path);
    else map.set(op.path, op.merge ? { ...(map.get(op.path) || {}), ...clone(op.data) } : clone(op.data));
  }
  return map;
};

function evaluate(target, docs) {
  const q = target.type === 'query' ? target : { coll: target, constraints: [] };
  const base = q.coll.path;
  let rows = [...docs.entries()]
    .filter(([p]) => p.startsWith(`${base}/`) && !p.slice(base.length + 1).includes('/'))
    .map(([p, data]) => ({ id: p.slice(base.length + 1), path: p, data }));
  for (const c of q.constraints) {
    if (c.kind !== 'where') continue;
    const v = val(c.value);
    rows = rows.filter((r) => {
      const x = val(r.data[c.field]);
      if (x === undefined || x === null) return false;
      return { '>=': x >= v, '<=': x <= v, '>': x > v, '<': x < v, '==': x === v, '!=': x !== v }[c.op];
    });
  }
  const ob = q.constraints.find((c) => c.kind === 'orderBy');
  rows.sort((a, b) => {
    if (!ob) return a.id < b.id ? -1 : 1;
    const d = val(a.data[ob.field]) - val(b.data[ob.field]);
    return (ob.dir === 'desc' ? -d : d) || (a.id < b.id ? -1 : 1);
  });
  const sa = q.constraints.find((c) => c.kind === 'startAfter');
  if (sa && ob) {
    const v = val(sa.value?.data ? sa.value.data()[ob.field] : sa.value);
    rows = rows.filter((r) => (ob.dir === 'desc' ? val(r.data[ob.field]) < v : val(r.data[ob.field]) > v));
  }
  const lim = q.constraints.find((c) => c.kind === 'limit');
  return lim ? rows.slice(0, lim.n) : rows;
}

class FakeClient {
  constructor(backend, { persistAuthKey = null } = {}) {
    this.backend = backend;
    this.cache = new Map();
    this.pending = []; // [{ops, resolve, reject}]
    this.listeners = new Set();
    this.user = null;
    this.authListeners = new Set();
    this.networkDisabled = false;
    this.persistAuthKey = persistAuthKey;
    if (persistAuthKey && typeof localStorage !== 'undefined') {
      try { this.user = JSON.parse(localStorage.getItem(persistAuthKey) || 'null'); } catch { /* ignore */ }
    }
    backend.clients.add(this);
  }

  get connected() { return this.backend.online && !this.networkDisabled; }

  _base() { return this.connected ? this.backend.docs : this.cache; }

  _view() {
    if (!this.pending.length) return this._base();
    const m = new Map(this._base());
    this.pending.forEach((p) => applyOps(m, p.ops));
    return m;
  }

  _pendingPaths() { return new Set(this.pending.flatMap((p) => p.ops.map((o) => o.path))); }

  _syncCache() { if (this.connected) this.cache = new Map([...this.backend.docs].map(([k, v]) => [k, clone(v)])); }

  _onNetwork() {
    if (this.connected) { this._syncCache(); this._drain(); }
    this._notify();
  }

  // ----- writes -----
  write(ops) {
    return new Promise((resolve, reject) => {
      this.pending.push({ ops, resolve, reject });
      this._notify();
      if (this.connected) setTimeout(() => this._drain(), 0);
    });
  }

  _drain() {
    if (!this.connected) return;
    const batch = this.pending.splice(0, this.pending.length);
    for (const p of batch) {
      const b = this.backend;
      let denied = null;
      if (b.rules.denyWrites) denied = 'permission-denied';
      else if (b.rules.requireAuth && !this.user) denied = 'permission-denied';
      else if (b.rules.validate && p.ops.some((o) => o.type === 'set' && !validateLikeRules(o.path.split('/')[0], o.merge ? { ...(b.docs.get(o.path) || {}), ...o.data } : o.data))) denied = 'permission-denied';
      if (denied) { p.reject(fire(denied, 'Missing or insufficient permissions.')); continue; }
      applyOps(b.docs, p.ops);
      p.ops.forEach((o) => { if (o.type === 'set') b.stats.docsWritten += 1; else b.stats.docsDeleted += 1; });
      p.resolve();
    }
    this.backend._save();
    this.backend.clients.forEach((c) => { c._syncCache(); c._notify(); });
  }

  // ----- reads -----
  async getDocs(target) {
    await Promise.resolve();
    if (this.backend.rules.failReads) throw fire(this.backend.rules.failReads);
    if (this.backend.rules.requireAuth && !this.user) throw fire('permission-denied', 'Missing or insufficient permissions.');
    const rows = evaluate(target, this._view());
    if (this.connected) this.backend.stats.docsRead += rows.length;
    return this._snapshot(rows, !this.connected);
  }

  _snapshot(rows, fromCache, changes = []) {
    const pend = this._pendingPaths();
    const docs = rows.map((r) => ({
      id: r.id,
      ref: { type: 'doc', path: r.path, id: r.id },
      data: () => clone(r.data),
      exists: () => true,
      metadata: { fromCache, hasPendingWrites: pend.has(r.path) },
    }));
    return {
      docs, size: docs.length, empty: docs.length === 0,
      metadata: { fromCache, hasPendingWrites: docs.some((d) => d.metadata.hasPendingWrites) },
      docChanges: () => changes.map((c) => ({ type: c.type, doc: docs.find((d) => d.id === c.id) || { id: c.id, data: () => ({}), metadata: { hasPendingWrites: false } } })),
      forEach: (fn) => docs.forEach(fn),
    };
  }

  onSnapshot(target, options, next, error) {
    const listener = { target, options: options || {}, next, error, last: null, lastMeta: null, closed: false, firstServer: false };
    this.listeners.add(listener);
    queueMicrotask(() => {
      if (listener.closed) return;
      const be = this.backend;
      if (be.rules.failReads) return error?.(fire(be.rules.failReads));
      if (be.rules.requireAuth && !this.user) return error?.(fire('permission-denied', 'Missing or insufficient permissions.'));
      const local = new Map(this.cache);
      this.pending.forEach((p) => applyOps(local, p.ops));
      const hasLocal = target.type === 'doc' ? local.has(target.path) : evaluate(target, local).length > 0;
      // like the SDK: with an empty cache the first snapshot only arrives once the server answered
      if (!this.connected || hasLocal) this._emit(listener, true);
      if (this.connected) setTimeout(() => { if (!listener.closed) { this._syncCache(); this._emit(listener, false); } }, 0);
    });
    return () => { listener.closed = true; this.listeners.delete(listener); };
  }

  _emit(listener, initial) {
    const { target, options } = listener;
    if (this.connected && !initial) listener.firstServer = true;
    const fc = !(this.connected && listener.firstServer);
    const isDoc = target.type === 'doc';
    const view = this._view();
    const rows = isDoc ? (view.has(target.path) ? [{ id: target.id, path: target.path, data: view.get(target.path) }] : []) : evaluate(target, view);
    const pend = this._pendingPaths();
    const sig = new Map(rows.map((r) => [r.id, JSON.stringify(r.data) + (pend.has(r.path) ? '*' : '')]));
    const changes = [];
    if (listener.last) {
      sig.forEach((v, id) => { if (!listener.last.has(id)) changes.push({ type: 'added', id }); else if (listener.last.get(id) !== v) changes.push({ type: 'modified', id }); });
      listener.last.forEach((_, id) => { if (!sig.has(id)) changes.push({ type: 'removed', id }); });
    } else rows.forEach((r) => changes.push({ type: 'added', id: r.id }));
    const meta = `${fc}`;
    const metaChanged = listener.lastMeta !== null && listener.lastMeta !== meta;
    const firstEmit = listener.last === null;
    if (!firstEmit && !changes.length && !(options.includeMetadataChanges && metaChanged)) { listener.lastMeta = meta; return; }
    if (this.connected && !fc) this.backend.stats.docsRead += changes.filter((c) => c.type !== 'removed' && !pend.has(`${target.path || target.coll?.path}/${c.id}`)).length * (firstEmit || true ? 1 : 1);
    listener.last = sig;
    listener.lastMeta = meta;
    if (isDoc) {
      const r = rows[0];
      listener.next({
        id: target.id, exists: () => !!r, data: () => (r ? clone(r.data) : undefined),
        metadata: { fromCache: fc, hasPendingWrites: pend.has(target.path) },
      });
    } else {
      listener.next(this._snapshot(rows, fc, changes));
    }
  }

  _notify() { this.listeners.forEach((l) => { if (l.last !== null) this._emit(l, false); }); }

  // ----- auth -----
  _setUser(u) {
    this.user = u;
    if (this.persistAuthKey && typeof localStorage !== 'undefined') localStorage.setItem(this.persistAuthKey, JSON.stringify(u));
    this.authListeners.forEach((cb) => cb(u));
    this.backend.clients.forEach((c) => c._notify());
  }
}

/** Builds { app, firestore, auth } objects shaped like firebase/app, firebase/firestore, firebase/auth. */
export function createFakeSdk(backend, opts) {
  const client = new FakeClient(backend, opts);
  const refOf = (base, ...parts) => {
    const path = [base.path || base.name, ...parts].filter(Boolean).join('/');
    return parts.length % 2 === 1 && base.type === 'db' ? { type: 'collection', path, name: path } : { type: 'doc', path, id: parts[parts.length - 1], parent: base };
  };
  const db = { type: 'db', client };
  const firestore = {
    Timestamp,
    initializeFirestore: () => db,
    getFirestore: () => db,
    persistentLocalCache: () => ({}),
    persistentMultipleTabManager: () => ({}),
    collection: (d, name) => ({ type: 'collection', path: name }),
    doc: (base, ...parts) => (base.type === 'collection' ? { type: 'doc', path: `${base.path}/${parts[0]}`, id: parts[0] } : { type: 'doc', path: parts.join('/'), id: parts[parts.length - 1] }),
    query: (coll, ...constraints) => ({ type: 'query', coll, constraints }),
    where: (field, op, value) => ({ kind: 'where', field, op, value }),
    orderBy: (field, dir = 'asc') => ({ kind: 'orderBy', field, dir }),
    limit: (n) => ({ kind: 'limit', n }),
    startAfter: (value) => ({ kind: 'startAfter', value }),
    getDocs: (t) => client.getDocs(t),
    getDocFromServer: async (ref) => {
      if (!client.connected) throw fire('unavailable', 'Failed to get document because the client is offline.');
      await Promise.resolve();
      if (backend.rules.requireAuth && !client.user) throw fire('permission-denied');
      const d = client._view().get(ref.path);
      backend.stats.docsRead += d ? 1 : 0;
      return { id: ref.id, exists: () => !!d, data: () => clone(d), metadata: { fromCache: false, hasPendingWrites: false } };
    },
    setDoc: (ref, data, options = {}) => client.write([{ type: 'set', path: ref.path, data, merge: !!options.merge }]),
    deleteDoc: (ref) => client.write([{ type: 'delete', path: ref.path }]),
    writeBatch: () => {
      const ops = [];
      return {
        set: (ref, data, o = {}) => ops.push({ type: 'set', path: ref.path, data, merge: !!o.merge }),
        delete: (ref) => ops.push({ type: 'delete', path: ref.path }),
        commit: () => client.write(ops),
      };
    },
    onSnapshot: (target, ...args) => {
      const hasOptions = typeof args[0] !== 'function';
      return client.onSnapshot(target, hasOptions ? args[0] : {}, hasOptions ? args[1] : args[0], hasOptions ? args[2] : args[1]);
    },
    enableNetwork: async () => { client.networkDisabled = false; client._onNetwork(); },
    disableNetwork: async () => { client.networkDisabled = true; client._onNetwork(); },
  };
  const authObj = { client, get currentUser() { return client.user; } };
  const auth = {
    getAuth: () => authObj,
    onAuthStateChanged: (a, cb) => {
      client.authListeners.add(cb);
      queueMicrotask(() => cb(client.user));
      return () => client.authListeners.delete(cb);
    },
    signInAnonymously: async () => {
      if (!backend.rules.anonymousEnabled) throw fire('auth/operation-not-allowed', 'Anonymous sign-in is disabled');
      if (!client.connected) throw fire('auth/network-request-failed');
      client._setUser({ uid: `anon-${Math.random().toString(36).slice(2, 8)}`, email: null, isAnonymous: true });
    },
    signInWithEmailAndPassword: async (a, email, password) => {
      if (!client.connected) throw fire('auth/network-request-failed');
      if (backend.users.get(email) !== password) throw fire('auth/invalid-credential', 'Wrong credentials');
      client._setUser({ uid: `user-${email}`, email, isAnonymous: false });
    },
    signOut: async () => client._setUser(null),
  };
  const app = { initializeApp: (config) => ({ config }) };
  return { app, firestore, auth, client, db };
}
