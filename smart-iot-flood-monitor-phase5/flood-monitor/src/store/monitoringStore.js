import { AlertEngine } from '../lib/alertEngine';
import { applyOps, closeStaleAlerts, validateAlerts } from '../lib/alertOps';
import { computeConnection } from '../lib/connection';
import { getRiskLevel } from '../lib/constants';
import { applyNotificationOps, validateNotifications } from '../lib/notifications';
import { PREF_DEFAULTS, sanitizePref, validatePrefs } from '../lib/prefs';
import { READINGS_LIMIT, shouldStore, toReading, validateReadings } from '../lib/readings';
import { simStatus } from '../lib/simStatus';
import { alertIdsFromOps, mergeReadings, mergeVersioned, noteIdsFromOps, stamp } from '../lib/syncOps';
import { createWriter, loadItem, readLegacy, removeLegacy, storageAvailable } from '../lib/storage';

const HISTORY_LIMIT = 3600; // raw ESP32 packets kept in memory (live views)
const LEGACY_ALERT_KEY = 'flood-monitor.alerts.v1';
const DEFAULT_DELAYS = { readings: 10000, alerts: 300, notifications: 300, prefs: 500 };
const LABELS = { readings: 'historical readings', alerts: 'alert history', notifications: 'notifications', prefs: 'preferences' };
const LOCAL_ONLY = ['readings', 'alerts', 'notifications'];

const initialCloud = (cloudExpected) => ({
  configured: cloudExpected,
  mode: cloudExpected ? 'cloud' : 'local',
  state: cloudExpected ? 'connecting' : 'disabled',
  detail: cloudExpected ? 'Starting Firebase...' : 'Local mode: data is stored in this browser only.',
  authMode: 'anonymous',
  authState: 'none',
  authBusy: false,
  authError: null,
  user: null,
  pending: 0,
  pendingIds: new Set(),
  lastSyncAt: null,
  verifiedAt: null,
  hydrating: false,
  hydrated: false,
  canLoadOlder: false,
  error: null,
});

/**
 * Framework-agnostic application store. It owns everything the UI shows:
 * live packets, readings, alerts, notifications, preferences and the cloud status.
 *
 * Data flow:  telemetry service -> readings / Phase 3 alert engine -> notifications
 *             -> (local mode) localStorage    or    (cloud mode) CloudSync -> Firestore
 *
 * In cloud mode Firestore is the source of truth: the store hydrates from it, keeps
 * an in-memory copy for fast rendering, and queues every change for CloudSync.
 * React reads the store through useSyncExternalStore (context/MonitoringContext.jsx).
 */
export class MonitoringStore {
  constructor({ service, writeDelays = {}, cloudExpected = false }) {
    this.service = service;
    this.listeners = new Set();
    this.engine = new AlertEngine();
    this.sessionId = Math.random().toString(36).slice(2, 8);
    this.sync = null;
    this._seen = new Set();
    this._running = false;
    this._offs = [];
    const delays = { ...DEFAULT_DELAYS, ...writeDelays };

    const notices = [];
    this.available = storageAvailable();
    if (!this.available && !cloudExpected) {
      notices.push({ id: 'unavailable', level: 'warning', text: 'Browser storage is unavailable. The app works, but data will not survive a refresh.' });
    }

    // preferences are always local (they are UI settings)
    const pRes = this._load('prefs', validatePrefs, notices);
    const prefs = pRes.data ?? { ...PREF_DEFAULTS };

    // readings / alerts / notifications: localStorage only in local mode (cloud mode starts empty and hydrates from Firestore)
    this.localPersist = !cloudExpected;
    const local = cloudExpected ? { readings: [], alerts: [], notifications: [] } : this._loadLocalData(notices);
    const restored = { readings: local.readings.length, alerts: local.alerts.length, notifications: local.notifications.length };

    this._lastReading = local.readings.length ? local.readings[local.readings.length - 1] : null;
    this.state = {
      history: [],
      serial: [],
      controls: service.getState(),
      alerts: local.alerts,
      notifications: local.notifications,
      readings: local.readings,
      prefs,
      now: Date.now(),
      suppressed: 0,
      selectedNotificationId: null,
      storage: { available: this.available, notices, lastSavedAt: null, restored },
      cloud: initialCloud(cloudExpected),
    };

    const make = (name, getData, onQuota) =>
      createWriter({ name, delay: delays[name], getData, onQuota, onResult: (res) => this._onWrite(res) });
    this.writers = {
      readings: make('readings', () => this.state.readings, () => this._trimReadings()),
      alerts: make('alerts', () => this.state.alerts),
      notifications: make('notifications', () => this.state.notifications),
      prefs: make('prefs', () => this.state.prefs),
    };
    if (this._staleClosed) this.writers.alerts.markDirty();

    this.actions = this._buildActions();
  }

  // ---------- local persistence ----------
  _load(name, validate, notices) {
    const res = loadItem(name, validate);
    if (res.status === 'corrupt') {
      notices.push({ id: `corrupt-${name}`, level: 'warning', text: `Stored ${LABELS[name]} could not be read and was reset.` });
    }
    return res;
  }

  _loadLocalData(notices) {
    const readings = this._load('readings', validateReadings, notices).data ?? [];
    const aRes = this._load('alerts', validateAlerts, notices);
    let alerts = aRes.data;
    if (!alerts && aRes.status === 'missing') {
      const legacy = validateAlerts(readLegacy(LEGACY_ALERT_KEY)); // Phase 2/3 storage key
      if (legacy) alerts = legacy;
    }
    removeLegacy(LEGACY_ALERT_KEY);
    const before = alerts ?? [];
    alerts = closeStaleAlerts(before, Date.now());
    this._staleClosed = alerts.some((a, i) => a !== before[i]);
    const notifications = this._load('notifications', validateNotifications, notices).data ?? [];
    return { readings, alerts, notifications };
  }

  /** Marks data for saving to localStorage (preferences always; the rest only in local mode). */
  _dirty(name) {
    if (name === 'prefs' || this.localPersist) this.writers[name].markDirty();
  }

  // ---------- subscription (useSyncExternalStore) ----------
  subscribe = (fn) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getState = () => this.state;

  _set(patch) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  // ---------- lifecycle ----------
  /** Subscribe to the telemetry service (no timers). Used directly by tests. */
  attach() {
    if (this._attached) return;
    this._attached = true;
    const svc = this.service;
    this._offs = [
      svc.on('packets', (ps) => this._onPackets(ps)),
      svc.on('serial', (lines) => this._set({ serial: [...this.state.serial, ...lines].slice(-80) })),
      svc.on('state', (s) => this._set({ controls: s })),
      svc.on('reset', () => this._onReset()),
    ];
    this._set({ controls: svc.getState(), history: svc.getHistory() });
    svc.setSpeed(this.state.prefs.simSpeed);
    svc.setLoop(this.state.prefs.autoLoop);
  }

  start() {
    if (this._running) return () => this.stop();
    this._running = true;
    this.attach();
    this.service.start();
    if (typeof window !== 'undefined') {
      this._onHide = () => this.flush();
      window.addEventListener('pagehide', this._onHide);
      document.addEventListener('visibilitychange', this._onHide);
    }
    return () => this.stop();
  }

  stop() {
    if (!this._running) return;
    this._running = false;
    this._attached = false;
    this._offs.forEach((off) => off());
    this._offs = [];
    this.service.stop();
    this.flush();
    if (typeof window !== 'undefined' && this._onHide) {
      window.removeEventListener('pagehide', this._onHide);
      document.removeEventListener('visibilitychange', this._onHide);
    }
  }

  flush() {
    Object.values(this.writers).forEach((w) => w.flush());
    this.sync?.flush();
  }

  // ---------- cloud (Firestore) ----------
  setCloudStatus(patch) {
    this._set({ cloud: { ...this.state.cloud, ...patch } });
  }

  /** Called by the cloud controller once the user is signed in. */
  attachSync(sync) {
    this.sync = sync;
    this.localPersist = false;
    LOCAL_ONLY.forEach((n) => this.writers[n].cancel());
    this.setCloudStatus({ mode: 'cloud' });
    // anything created before the cloud was ready (this session only) still has to be uploaded
    const { readings, alerts, notifications } = this.state;
    if (readings.length) sync.queueReadings(readings);
    if (alerts.length) sync.queueAlerts(new Set(alerts.map((a) => a.id)));
    if (notifications.length) sync.queueNotifications(new Set(notifications.map((n) => n.id)));
  }

  detachSync() {
    this.sync = null;
    this.setCloudStatus({ pending: 0, pendingIds: new Set(), hydrated: false, hydrating: false, canLoadOlder: false });
  }

  /** On sign-out: drop cloud data from memory (it belongs to the signed-in user). */
  clearCloudData() {
    this._lastReading = null;
    this.engine.reset();
    this._set({ readings: [], alerts: [], notifications: [], selectedNotificationId: null, suppressed: 0 });
  }

  /** "Continue without Firebase": switch to browser storage like Phase 4. */
  enableLocalMode() {
    this.sync = null;
    const notices = [...this.state.storage.notices];
    const local = this._loadLocalData(notices);
    this.localPersist = true;
    const readings = mergeReadings(local.readings, this.state.readings, READINGS_LIMIT);
    this._lastReading = readings.length ? readings[readings.length - 1] : null;
    this._set({
      readings,
      alerts: mergeVersioned(local.alerts, this.state.alerts, 300).list,
      notifications: mergeVersioned(local.notifications, this.state.notifications, 100).list,
      storage: { ...this.state.storage, notices, restored: { readings: local.readings.length, alerts: local.alerts.length, notifications: local.notifications.length } },
      cloud: { ...initialCloud(false), configured: this.state.cloud.configured, detail: 'Local mode: Firebase is switched off for this session. Data is stored in this browser only.' },
    });
    LOCAL_ONLY.forEach((n) => this.writers[n].markDirty());
  }

  /** Hooks handed to CloudSync (the only way Firebase talks to the store). */
  cloudHooks() {
    return {
      getState: () => ({ alerts: this.state.alerts, notifications: this.state.notifications }),
      onStatus: (patch) => this.setCloudStatus(patch),
      onSettings: (d) => this._applyRemoteSettings(d),
      onHydrate: (data) => this._onHydrate(data),
      onRemote: (data) => this._onRemote(data),
      onRemoved: (kind, ids) => this._onRemoved(kind, ids),
    };
  }

  _applyRemoteSettings(d) {
    const interval = sanitizePref('storageIntervalSec', d.storageIntervalSec);
    const retention = sanitizePref('retentionDays', d.retentionDays);
    const prefs = { ...this.state.prefs };
    if (interval !== undefined) prefs.storageIntervalSec = interval;
    if (retention !== undefined) {
      prefs.retentionDays = retention;
      this.sync?.setRetentionDays(retention);
    }
    this._set({ prefs });
    this._dirty('prefs');
  }

  _onHydrate({ readings, alerts, notifications }) {
    const now = Date.now();
    // alerts still "active" from another (closed) session cannot be live any more
    const closed = new Set();
    const remoteAlerts = alerts.map((a) => {
      if (!a.resolvedAt && a.sid !== this.sessionId) {
        closed.add(a.id);
        return { ...a, resolvedAt: now, resolvedNote: 'Session ended', _u: now };
      }
      return a;
    });
    const mergedReadings = mergeReadings(this.state.readings, readings, READINGS_LIMIT);
    this._lastReading = this._lastReading ?? mergedReadings[mergedReadings.length - 1] ?? null;
    this._set({
      readings: mergedReadings,
      alerts: mergeVersioned(this.state.alerts, remoteAlerts, 300).list,
      notifications: mergeVersioned(this.state.notifications, notifications, 100).list,
    });
    if (closed.size) this.sync?.queueAlerts(closed);
  }

  _onRemote({ readings, alerts, notifications }) {
    const patch = {};
    if (readings?.length) patch.readings = mergeReadings(this.state.readings, readings, READINGS_LIMIT);
    if (alerts?.length) patch.alerts = mergeVersioned(this.state.alerts, alerts, 300).list;
    if (notifications?.length) patch.notifications = mergeVersioned(this.state.notifications, notifications, 100).list;
    if (Object.keys(patch).length) this._set(patch);
  }

  _onRemoved(kind, ids) {
    const gone = new Set(ids);
    if (kind === 'alerts') this._set({ alerts: this.state.alerts.filter((a) => !gone.has(a.id)) });
    if (kind === 'notifications') {
      this._set({
        notifications: this.state.notifications.filter((n) => !gone.has(n.id)),
        selectedNotificationId: gone.has(this.state.selectedNotificationId) ? null : this.state.selectedNotificationId,
      });
    }
  }

  // ---------- data pipeline ----------
  _storageIntervalMs() {
    return this.state.cloud.mode === 'cloud' ? this.state.prefs.storageIntervalSec * 1000 : 0;
  }

  _onPackets(ps) {
    const s = this.state;

    // 1) readings: one record per sample (local) or per storage interval + every risk change (cloud)
    const status = simStatus(s.controls);
    const intervalMs = this._storageIntervalMs();
    const added = [];
    for (const p of ps) {
      const r = toReading(p, status);
      if (this._seen.has(r.id)) continue;
      this._seen.add(r.id);
      if (this._seen.size > 2000) {
        let n = 0;
        for (const id of this._seen) {
          this._seen.delete(id);
          if ((n += 1) >= 500) break;
        }
      }
      if (shouldStore(this._lastReading, r, { intervalMs })) {
        added.push(r);
        this._lastReading = r;
      }
    }
    let { readings } = s;
    if (added.length) {
      readings = [...readings, ...added];
      if (readings.length > READINGS_LIMIT) readings = readings.slice(readings.length - READINGS_LIMIT);
      this._dirty('readings');
      this.sync?.queueReadings(added);
    }

    // 2) Phase 3 alert engine -> alert history -> in-app notifications
    const ops = ps.flatMap((p) => this.engine.processPacket(p));
    const alertPatch = this._applyAlertOps(ops, s);

    const history = [...s.history, ...ps];
    this._set({
      history: history.length > HISTORY_LIMIT ? history.slice(history.length - HISTORY_LIMIT) : history,
      readings, ...alertPatch, suppressed: this.engine.suppressed,
    });
  }

  /** Applies engine operations, stamps changed items and queues them for the cloud. */
  _applyAlertOps(ops, s) {
    if (!ops.length) return {};
    const now = Date.now();
    let alerts = applyOps(s.alerts, ops);
    let notifications = applyNotificationOps(s.notifications, ops);
    const aIds = alertIdsFromOps(ops);
    const nIds = noteIdsFromOps(ops, notifications);
    alerts = stamp(alerts, aIds, now, { sid: this.sessionId });
    notifications = stamp(notifications, nIds, now);
    this._dirty('alerts');
    this._dirty('notifications');
    this.sync?.queueAlerts(aIds);
    this.sync?.queueNotifications(nIds);
    return { alerts, notifications };
  }

  _onReset() {
    this.engine.reset();
    this._lastReading = null;
    const now = Date.now();
    const closed = new Set();
    const alerts = this.state.alerts.map((a) => {
      if (a.resolvedAt) return a;
      closed.add(a.id);
      return { ...a, resolvedAt: now, resolvedNote: 'Simulation reset', _u: now };
    });
    this._set({ history: this.service.getHistory(), serial: [], alerts, suppressed: 0 });
    if (closed.size) {
      this._dirty('alerts');
      this.sync?.queueAlerts(closed);
    }
  }

  /** 1 Hz clock; also watches the telemetry link (it may drop without any packet arriving). */
  tick(nowMs) {
    const s = this.state;
    const latest = s.history[s.history.length - 1];
    const conn = computeConnection(s.controls, latest, nowMs);
    const patch = { now: nowMs };
    if (conn !== 'paused') {
      const ctx = latest
        ? { waterCm: latest.water.heightCm, pct: latest.water.percentage, rain: latest.rain.intensityMmH, flow: latest.flow.speedMs, riskId: this._riskOf(latest) }
        : {};
      Object.assign(patch, this._applyAlertOps(this.engine.processConnection(conn, nowMs, ctx), s));
    }
    this._set(patch);
  }

  _riskOf(p) {
    return getRiskLevel(p.water.percentage).id;
  }

  // ---------- persistence callbacks ----------
  _onWrite(res) {
    const storage = { ...this.state.storage };
    if (res.ok) {
      storage.lastSavedAt = Date.now();
    } else if (res.error === 'unavailable' && storage.available) {
      storage.available = false;
      storage.notices = [...storage.notices, { id: 'unavailable', level: 'warning', text: 'Browser storage stopped working. Data stays in memory only.' }];
    } else if (res.error === 'quota' && !storage.notices.some((n) => n.id === 'quota')) {
      storage.notices = [...storage.notices, { id: 'quota', level: 'warning', text: 'Browser storage is full. Older readings were trimmed to keep saving.' }];
    }
    this._set({ storage });
  }

  _trimReadings() {
    const readings = this.state.readings.slice(Math.ceil(this.state.readings.length / 2));
    const { storage } = this.state;
    const notices = storage.notices.some((n) => n.id === 'quota')
      ? storage.notices
      : [...storage.notices, { id: 'quota', level: 'warning', text: 'Browser storage is full. Older readings were trimmed to keep saving.' }];
    this._set({ readings, storage: { ...storage, notices } });
    return readings;
  }

  // ---------- actions ----------
  _buildActions() {
    const svc = this.service;
    /** Applies fn to every alert / notification; changed ones are stamped and queued for saving. */
    const change = (key, queue, dirtyName, fn) => {
      const now = Date.now();
      const ids = new Set();
      const next = this.state[key].map((x) => {
        const y = fn(x);
        if (y === x) return x;
        ids.add(x.id);
        return { ...y, _u: now };
      });
      if (!ids.size) return;
      this._set({ [key]: next });
      this._dirty(dirtyName);
      this.sync?.[queue](ids);
    };
    const mapAlerts = (fn) => change('alerts', 'queueAlerts', 'alerts', fn);
    const mapNotes = (fn) => change('notifications', 'queueNotifications', 'notifications', fn);

    return {
      // simulation
      setScenario: (id) => svc.setScenario(id),
      startAuto: (opts) => svc.startAuto(opts),
      setLoop: (v) => { svc.setLoop(v); this.actions.setPref('autoLoop', v); },
      applyReadings: (v) => svc.applyReadings(v, 'manual'),
      applyPreset: (id) => svc.applyPreset(id),
      setSpeed: (v) => { svc.setSpeed(v); this.actions.setPref('simSpeed', v); },
      pause: () => svc.setPaused(true),
      resume: () => svc.setPaused(false),
      injectSurge: (cm) => svc.injectSurge(cm),
      setSensorFault: (f) => svc.setSensorFault(f),
      setNetworkState: (n) => svc.setNetworkState(n),
      resetSimulation: () => svc.reset(),

      // alerts
      acknowledgeAlert: (id) => mapAlerts((a) => (a.id === id && !a.acknowledged ? { ...a, acknowledged: true } : a)),
      acknowledgeAll: () => mapAlerts((a) => (a.acknowledged ? a : { ...a, acknowledged: true })),
      clearAlerts: () => {
        this.engine.forgetMemory();
        this._set({ alerts: [] });
        this._dirty('alerts');
        this.sync?.clear('alerts');
      },

      // notifications
      markNotificationRead: (id) => mapNotes((n) => (n.id === id && !n.read ? { ...n, read: true } : n)),
      markAllNotificationsRead: () => mapNotes((n) => (n.read ? n : { ...n, read: true })),
      clearNotifications: () => {
        this._set({ notifications: [], selectedNotificationId: null });
        this._dirty('notifications');
        this.sync?.clear('notifications');
      },
      dismissNotification: (id) => {
        this._set({
          notifications: this.state.notifications.filter((n) => n.id !== id),
          selectedNotificationId: this.state.selectedNotificationId === id ? null : this.state.selectedNotificationId,
        });
        this._dirty('notifications');
        this.sync?.deleteDocs('notifications', [id]);
      },
      openNotification: (id) => {
        mapNotes((n) => (n.id === id && !n.read ? { ...n, read: true } : n));
        this._set({ selectedNotificationId: id });
      },
      closeNotification: () => this._set({ selectedNotificationId: null }),

      // history / preferences / notices
      clearReadings: () => {
        this._lastReading = null;
        this._set({ readings: [] });
        this._dirty('readings');
        this.sync?.clear('readings');
      },
      /** Fetches one page of older readings from Firestore (cloud mode). Returns how many were added. */
      loadOlderReadings: async () => {
        if (!this.sync) return 0;
        const oldest = this.state.readings.length ? this.state.readings[0].t : Date.now();
        const older = await this.sync.loadOlderReadings(oldest);
        if (older.length) this._set({ readings: mergeReadings(this.state.readings, older, READINGS_LIMIT) });
        return older.length;
      },
      setPref: (key, value) => {
        const v = sanitizePref(key, value);
        if (v === undefined || this.state.prefs[key] === v) return;
        this._set({ prefs: { ...this.state.prefs, [key]: v } });
        this._dirty('prefs');
      },
      /** storageIntervalSec / retentionDays are also saved to Firestore (system_settings/app). */
      setCloudSetting: (key, value) => {
        this.actions.setPref(key, value);
        const { storageIntervalSec, retentionDays } = this.state.prefs;
        this.sync?.saveSettings({ storageIntervalSec, retentionDays });
      },
      /** One-time import of data saved in this browser (Phase 4) into Firestore. */
      uploadLocalData: () => {
        const notices = [];
        const local = this._loadLocalData(notices);
        const readings = mergeReadings(this.state.readings, local.readings, READINGS_LIMIT);
        const a = mergeVersioned(this.state.alerts, local.alerts.map((x) => ({ ...x, _u: x._u ?? x.ts })), 300);
        const n = mergeVersioned(this.state.notifications, local.notifications.map((x) => ({ ...x, _u: x._u ?? x.ts })), 100);
        this._set({ readings, alerts: a.list, notifications: n.list });
        this.sync?.queueReadings(local.readings);
        this.sync?.queueAlerts(new Set(local.alerts.map((x) => x.id)));
        this.sync?.queueNotifications(new Set(local.notifications.map((x) => x.id)));
        return { readings: local.readings.length, alerts: local.alerts.length, notifications: local.notifications.length };
      },
      dismissNotice: (id) => {
        const storage = { ...this.state.storage, notices: this.state.storage.notices.filter((x) => x.id !== id) };
        this._set({ storage });
      },
    };
  }
}
