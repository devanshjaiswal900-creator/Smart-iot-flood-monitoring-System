import { describeFirebaseError } from './errors';
import {
  alertFromDoc, alertToDoc, notificationFromDoc, notificationToDoc, readingFromDoc, readingToDoc,
} from './mappers';

export const COLLECTIONS = {
  readings: 'sensor_readings',
  alerts: 'alerts',
  notifications: 'notifications',
  settings: 'system_settings',
};
const BATCH_MAX = 400; // Firestore allows 500 operations per batch
const QUEUE_CAP = 3000; // readings waiting to be written (oldest dropped beyond this)
const MAX_INFLIGHT = 40; // batches handed to the SDK but not yet confirmed by the server
const PREFIX = { readings: 'r:', alerts: 'a:', notifications: 'n:' };

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

/**
 * Talks to Firestore for the monitoring store. The Firestore SDK functions are INJECTED (`fs`),
 * so the same code runs against the real `firebase/firestore` module or a test double.
 *
 * Cost control:
 *  - one document per STORED reading (the store applies the storage interval before queueing)
 *  - hydration reads only the last `hydrateWindowMin` minutes of readings (not the whole collection)
 *  - alerts / notifications use one capped listener each (its first snapshot is the hydration)
 *  - new readings from other devices arrive through a listener that only sees documents NEWER than start
 *  - older readings are fetched on demand, one page at a time
 *  - writes are batched; deterministic document ids make retries idempotent (no duplicates)
 *
 * Connection state is only 'connected' after a snapshot that did NOT come from the local cache,
 * i.e. after the Firestore server has really answered.
 */
export class CloudSync {
  constructor({
    fs, db, hooks, stationId = 'RS-01', retentionDays = 30, flushMs = 3000, retryMs = 15000, connectTimeoutMs = 7000,
    hydrateWindowMin = 60, hydrateLimit = 1500, olderPage = 200, now = () => Date.now(),
    isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
    win = typeof window !== 'undefined' ? window : null,
  }) {
    Object.assign(this, { fs, db, hooks, stationId, retentionDays, flushMs, retryMs, connectTimeoutMs, hydrateWindowMin, hydrateLimit, olderPage, now, isOnline, win });
    this.q = { readings: new Map(), alerts: new Set(), notifications: new Set() };
    this.pendingIds = new Set();
    this.inflight = 0;
    this.stopped = false;
    this.failStreak = 0; // consecutive failed writes, drives the retry back-off
    this.verified = false;
    this.hydrated = false;
    this.hydrating = false;
    this.unsubs = [];
    this.startedAtMs = now();
    this.s = { state: 'connecting', pending: 0, lastSyncAt: null };
  }

  // ---------- status ----------
  _status(patch) {
    Object.assign(this.s, patch);
    this.hooks.onStatus?.(patch);
  }

  _pending() {
    this._status({ pending: this.pendingIds.size, pendingIds: new Set(this.pendingIds) });
  }

  _onError(err) {
    const d = describeFirebaseError(err);
    if (d.state === 'offline') this.verified = false;
    this._status({ state: d.state, detail: `${d.title}. ${d.hint}`, error: { code: d.code, title: d.title, hint: d.hint } });
    return d;
  }

  // ---------- lifecycle ----------
  start() {
    const { fs, db } = this;
    this.stopped = false;
    this._status({ state: 'connecting', detail: 'Contacting Firestore...', error: null });

    // The settings document doubles as the connection probe: a snapshot that is NOT from
    // the local cache proves the server answered.
    const ref = fs.doc(db, COLLECTIONS.settings, 'app');
    this.unsubs.push(fs.onSnapshot(ref, { includeMetadataChanges: true }, (snap) => this._onSettings(snap), (err) => this._onError(err)));

    this._connectTimer = setTimeout(() => {
      if (!this.verified && this.s.state === 'connecting') {
        this._status({ state: 'offline', detail: 'Firestore did not answer. Check your internet connection, the project id and any ad-blocker. Data is kept on this device meanwhile.' });
      }
    }, this.connectTimeoutMs);

    if (this.win?.addEventListener) {
      this._onOffline = () => { this.verified = false; this._status({ state: 'offline', detail: 'Your device is offline. Changes are queued and will sync automatically.' }); };
      this._onOnline = () => { this.verified = false; this._status({ state: 'connecting', detail: 'Back online, reconnecting to Firestore...' }); };
      this.win.addEventListener('offline', this._onOffline);
      this.win.addEventListener('online', this._onOnline);
    }
    if (!this.isOnline()) this._onOffline?.();
  }

  stop() {
    this.stopped = true;
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    clearTimeout(this._connectTimer);
    clearTimeout(this._flushTimer);
    this._dueAt = null;
    if (this.win?.removeEventListener) {
      this.win.removeEventListener('offline', this._onOffline);
      this.win.removeEventListener('online', this._onOnline);
    }
  }

  /** Restart listeners and hydration (the "Retry" button). */
  retry() {
    this.stop();
    this.verified = false;
    this.hydrated = false;
    this.hydrating = false;
    this.start();
  }

  _onSettings(snap) {
    if (!snap.metadata.fromCache) {
      this.verified = true;
      clearTimeout(this._connectTimer);
      this._status({ state: 'connected', detail: 'Verified: the Firestore server answered.', error: null, verifiedAt: this.now() });
      if (snap.exists()) this.hooks.onSettings?.(snap.data());
      if (!this.hydrated) this.hydrate();
      else this._schedule(0); // send anything queued while offline
    } else if (this.verified) {
      this.verified = false;
      this._status({ state: 'offline', detail: 'Connection to Firestore lost. Showing cached data; new changes are queued and sync automatically.' });
    } else if (!this.isOnline()) {
      this._status({ state: 'offline', detail: 'Your device is offline.' });
    }
  }

  // ---------- reading from Firestore ----------
  async hydrate() {
    if (this.hydrating || this.hydrated) return;
    const { fs, db } = this;
    this.hydrating = true;
    this._status({ hydrating: true });
    try {
      const start = fs.Timestamp.fromMillis(this.now() - this.hydrateWindowMin * 60000);
      const readingsQ = fs.query(fs.collection(db, COLLECTIONS.readings), fs.where('t', '>=', start), fs.orderBy('t', 'desc'), fs.limit(this.hydrateLimit));
      const [rs, alerts, notifications] = await Promise.all([
        fs.getDocs(readingsQ),
        this._listenCollection('alerts', 300),
        this._listenCollection('notifications', 100),
      ]);
      const readings = rs.docs.map((d) => readingFromDoc(d.id, d.data())).sort((a, b) => a.t - b.t);
      this.hooks.onHydrate({ readings, alerts, notifications });
      this._listenReadingTail();
      this.hydrated = true;
      this._status({ hydrating: false, hydrated: true, canLoadOlder: true });
      this._schedule(0);
    } catch (err) {
      this._onError(err);
      this._status({ hydrating: false });
    } finally {
      this.hydrating = false;
    }
  }

  /** One capped listener. The first snapshot resolves with the data (that is the hydration read). */
  _listenCollection(kind, max) {
    const { fs, db } = this;
    const mapper = kind === 'alerts' ? alertFromDoc : notificationFromDoc;
    const q = fs.query(fs.collection(db, COLLECTIONS[kind]), fs.orderBy('t', 'desc'), fs.limit(max));
    return new Promise((resolve, reject) => {
      let first = true;
      this.unsubs.push(fs.onSnapshot(q, (snap) => {
        if (first) {
          first = false;
          resolve(snap.docs.map((d) => mapper(d.id, d.data())));
          return;
        }
        const changed = [];
        const removed = [];
        snap.docChanges().forEach((ch) => {
          if (ch.doc.metadata?.hasPendingWrites) return; // echo of our own local write
          // a rejected local write is "reverted" by Firestore and looks like a removal: never drop our own unsynced data
          if (ch.type === 'removed') { if (!this.pendingIds.has(PREFIX[kind] + ch.doc.id)) removed.push(ch.doc.id); }
          else changed.push(mapper(ch.doc.id, ch.doc.data()));
        });
        if (changed.length) this.hooks.onRemote?.({ [kind]: changed });
        // a doc also "disappears" when the capped window slides; only trust removals while the window is not full
        if (removed.length && snap.size < max) this.hooks.onRemoved?.(kind, removed);
      }, (err) => { if (first) { first = false; reject(err); } else this._onError(err); }));
    });
  }

  /** Readings written by another tab/device after this session started (no initial read cost). */
  _listenReadingTail() {
    const { fs, db } = this;
    const q = fs.query(fs.collection(db, COLLECTIONS.readings), fs.where('t', '>', fs.Timestamp.fromMillis(this.startedAtMs)), fs.orderBy('t', 'asc'));
    this.unsubs.push(fs.onSnapshot(q, (snap) => {
      const fresh = [];
      snap.docChanges().forEach((ch) => {
        if (ch.type === 'removed' || ch.doc.metadata?.hasPendingWrites) return;
        fresh.push(readingFromDoc(ch.doc.id, ch.doc.data()));
      });
      if (fresh.length) this.hooks.onRemote?.({ readings: fresh });
    }, (err) => this._onError(err)));
  }

  /** Older readings, one page at a time (Historical Data "Load older"). */
  async loadOlderReadings(beforeMs) {
    const { fs, db } = this;
    const q = fs.query(fs.collection(db, COLLECTIONS.readings), fs.where('t', '<', fs.Timestamp.fromMillis(beforeMs)), fs.orderBy('t', 'desc'), fs.limit(this.olderPage));
    try {
      const snap = await fs.getDocs(q);
      this._status({ canLoadOlder: snap.size >= this.olderPage });
      return snap.docs.map((d) => readingFromDoc(d.id, d.data())).sort((a, b) => a.t - b.t);
    } catch (err) {
      this._onError(err);
      return [];
    }
  }

  // ---------- writing to Firestore ----------
  _schedule(ms) {
    if (this.stopped) return;
    const due = this.now() + ms;
    if (this._dueAt && this._dueAt <= due) return;
    clearTimeout(this._flushTimer);
    this._dueAt = due;
    this._flushTimer = setTimeout(() => { this._dueAt = null; this.flush(); }, ms);
  }

  setRetentionDays(days) {
    this.retentionDays = days;
  }

  queueReadings(list) {
    for (const r of list) {
      this.q.readings.set(r.id, r);
      this.pendingIds.add(PREFIX.readings + r.id);
    }
    if (this.q.readings.size > QUEUE_CAP) {
      const drop = [...this.q.readings.keys()].slice(0, this.q.readings.size - QUEUE_CAP);
      drop.forEach((id) => { this.q.readings.delete(id); this.pendingIds.delete(PREFIX.readings + id); });
    }
    this._pending();
    this._schedule(this.flushMs);
  }

  queueAlerts(ids) {
    ids.forEach((id) => { this.q.alerts.add(id); this.pendingIds.add(PREFIX.alerts + id); });
    this._pending();
    this._schedule(300);
  }

  queueNotifications(ids) {
    ids.forEach((id) => { this.q.notifications.add(id); this.pendingIds.add(PREFIX.notifications + id); });
    this._pending();
    this._schedule(300);
  }

  /** Sends everything queued. Resolves when the server has confirmed (may wait while offline). */
  async flush() {
    if (this.inflight >= MAX_INFLIGHT) {
      this._schedule(this.retryMs);
      return { written: 0 };
    }
    const { fs, db } = this;
    const { Timestamp } = fs;
    const base = { Timestamp, stationId: this.stationId, retentionDays: this.retentionDays };
    const ops = [];
    for (const r of this.q.readings.values()) {
      ops.push({ key: PREFIX.readings + r.id, kind: 'readings', item: r, ref: fs.doc(db, COLLECTIONS.readings, r.id), data: readingToDoc(r, base) });
    }
    const { alerts, notifications } = this.hooks.getState();
    const aById = new Map(alerts.map((a) => [a.id, a]));
    const nById = new Map(notifications.map((n) => [n.id, n]));
    for (const id of this.q.alerts) {
      const a = aById.get(id);
      if (a) ops.push({ key: PREFIX.alerts + id, kind: 'alerts', item: a, ref: fs.doc(db, COLLECTIONS.alerts, id), data: alertToDoc(a, base) });
      else this.pendingIds.delete(PREFIX.alerts + id); // deleted before it was sent
    }
    for (const id of this.q.notifications) {
      const n = nById.get(id);
      if (n) ops.push({ key: PREFIX.notifications + id, kind: 'notifications', item: n, ref: fs.doc(db, COLLECTIONS.notifications, id), data: notificationToDoc(n, base) });
      else this.pendingIds.delete(PREFIX.notifications + id);
    }
    this.q.readings.clear();
    this.q.alerts.clear();
    this.q.notifications.clear();
    if (!ops.length) {
      this._pending();
      return { written: 0 };
    }
    const results = await Promise.all(chunk(ops, BATCH_MAX).map((c) => this._commit(c)));
    return { written: results.reduce((n, r) => n + (r.ok ? r.n : 0), 0) };
  }

  async _commit(ops) {
    const batch = this.fs.writeBatch(this.db);
    ops.forEach((op) => batch.set(op.ref, op.data));
    this.inflight += 1;
    try {
      await batch.commit();
      ops.forEach((op) => this.pendingIds.delete(op.key));
      this.failStreak = 0;
      this._status({ lastSyncAt: this.now() });
      // the server accepted a write: a previous "error" (e.g. rules fixed since) is over
      if (this.s.state === 'error' && this.verified) this._status({ state: 'connected', detail: 'Verified: the Firestore server accepted the latest write.', error: null });
      this._pending();
      return { ok: true, n: ops.length };
    } catch (err) {
      // keep the data: put it back in the queue and retry later (ids are deterministic, so a retry cannot duplicate)
      ops.forEach((op) => {
        if (op.kind === 'readings') this.q.readings.set(op.item.id, op.item);
        else this.q[op.kind].add(op.item.id);
      });
      this._onError(err);
      // exponential back-off (retryMs, 2x, 4x ... max 2 minutes) so a permanent error does not hammer Firestore
      this.failStreak += 1;
      this._schedule(Math.min(this.retryMs * 2 ** (this.failStreak - 1), 120000));
      return { ok: false, n: 0 };
    } finally {
      this.inflight -= 1;
    }
  }

  /** Deletes specific documents (dismissing a notification). */
  async deleteDocs(kind, ids) {
    ids.forEach((id) => {
      this.q[kind].delete(id);
      this.pendingIds.delete(PREFIX[kind] + id);
    });
    const batch = this.fs.writeBatch(this.db);
    ids.forEach((id) => batch.delete(this.fs.doc(this.db, COLLECTIONS[kind], id)));
    try { await batch.commit(); } catch (err) { this._onError(err); }
    this._pending();
  }

  /** Deletes a whole collection in pages of 400 (the "Clear history" buttons). */
  async clear(kind) {
    const { fs, db } = this;
    this.q[kind].clear();
    [...this.pendingIds].filter((k) => k.startsWith(PREFIX[kind])).forEach((k) => this.pendingIds.delete(k));
    this._pending();
    try {
      for (;;) {
        const snap = await fs.getDocs(fs.query(fs.collection(db, COLLECTIONS[kind]), fs.limit(BATCH_MAX)));
        if (snap.empty) break;
        const batch = fs.writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        if (snap.size < BATCH_MAX) break;
      }
    } catch (err) {
      this._onError(err);
    }
  }

  async saveSettings(settings) {
    const { fs, db } = this;
    this.retentionDays = settings.retentionDays ?? this.retentionDays;
    try {
      await fs.setDoc(fs.doc(db, COLLECTIONS.settings, 'app'), {
        storageIntervalSec: settings.storageIntervalSec,
        retentionDays: settings.retentionDays,
        stationId: this.stationId,
        updatedAt: fs.Timestamp.fromMillis(this.now()),
      }, { merge: true });
    } catch (err) {
      this._onError(err);
    }
  }

  /** Real round trip: write a test document, then read it back from the SERVER. */
  async testConnection(timeoutMs = 8000) {
    const { fs, db } = this;
    const started = Date.now();
    const run = async () => {
      const ref = fs.doc(db, COLLECTIONS.settings, 'connection_test');
      await fs.setDoc(ref, { t: fs.Timestamp.fromMillis(this.now()), by: 'connection-test' });
      const snap = await fs.getDocFromServer(ref);
      if (!snap.exists()) throw Object.assign(new Error('Test document was not found after writing it.'), { code: 'not-found' });
    };
    try {
      await Promise.race([
        run(),
        new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'unavailable' })), timeoutMs)),
      ]);
      return { ok: true, ms: Date.now() - started, detail: 'Wrote a test document and read it back from the Firestore server.' };
    } catch (err) {
      const d = describeFirebaseError(err);
      return { ok: false, ms: Date.now() - started, detail: `${d.title}. ${d.hint}`, code: d.code };
    }
  }
}
