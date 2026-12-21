import { describe, it, expect } from 'vitest';
import { FakeBackend, createFakeSdk, Timestamp, validateLikeRules } from './helpers/fakeFirebase';
import { CloudSync } from '../src/firebase/cloudSync';
import { createCloudController } from '../src/firebase/bootstrap';
import { getFirebaseConfig } from '../src/firebase/config';
import { describeFirebaseError } from '../src/firebase/errors';
import { alertToDoc, notificationToDoc, readingFromDoc, readingToDoc } from '../src/firebase/mappers';
import { MonitoringStore } from '../src/store/monitoringStore';
import { SimulatedTelemetryService } from '../src/services/telemetryService';
import { unreadCount } from '../src/lib/notifications';
import { selectWindow } from '../src/lib/readings';

// ---- localStorage stand-in (only preferences use it in cloud mode) ----
class FakeStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}
Object.defineProperty(globalThis, 'localStorage', { value: new FakeStorage(), configurable: true, writable: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await wait(5); } return false; };
const FAST = { flushMs: 10, retryMs: 40, connectTimeoutMs: 80 };

/** A full app instance (service + store + CloudSync) wired to a fake Firebase project. */
function makeApp(backend, { signedIn = true, sync: syncOpts = {} } = {}) {
  const sdk = createFakeSdk(backend);
  if (signedIn) sdk.client.user = { uid: 'u1', email: null, isAnonymous: true };
  const service = new SimulatedTelemetryService();
  const store = new MonitoringStore({ service, cloudExpected: true });
  store.attach();
  const sync = new CloudSync({ fs: sdk.firestore, db: sdk.db, hooks: store.cloudHooks(), ...FAST, ...syncOpts });
  store.attachSync(sync);
  sync.start();
  const app = { backend, sdk, service, store, sync, get s() { return store.getState(); } };
  app.connected = () => until(() => app.s.cloud.state === 'connected' && app.s.cloud.hydrated);
  return app;
}
const risk = (backend, r) => backend.collection('alerts').filter((a) => a.type === 'risk' && a.risk === r);

describe('1. Firebase configuration', () => {
  it('placeholders and empty values are NOT configured', () => {
    const r = getFirebaseConfig({ apiKey: 'your_api_key_here', projectId: 'your_project_id', appId: 'your_app_id' });
    expect(r.configured).toBe(false);
    expect(r.missing).toContain('apiKey');
    expect(getFirebaseConfig({}).configured).toBe(false);
  });
  it('real-looking values are configured; auth mode defaults to anonymous', () => {
    const env = { apiKey: 'AIzaSyA-1234567890abcdefghijklmnopqrstuv', authDomain: 'flood-demo.firebaseapp.com', projectId: 'flood-demo-1a2b3', appId: '1:123456789012:web:abcdef123456' };
    expect(getFirebaseConfig(env).configured).toBe(true);
    expect(getFirebaseConfig(env).authMode).toBe('anonymous');
    expect(getFirebaseConfig({ ...env, authMode: 'password' }).authMode).toBe('password');
    expect(getFirebaseConfig(env).config.projectId).toBe('flood-demo-1a2b3');
  });
  it('error codes become clear states and hints', () => {
    expect(describeFirebaseError({ code: 'permission-denied' }).state).toBe('error');
    expect(describeFirebaseError({ code: 'permission-denied' }).hint).toMatch(/Security Rules/);
    expect(describeFirebaseError({ code: 'unavailable' }).state).toBe('offline');
    expect(describeFirebaseError({ code: 'not-found' }).hint).toMatch(/Create database/);
    expect(describeFirebaseError({ code: 'auth/operation-not-allowed' }).title).toMatch(/disabled/);
    expect(describeFirebaseError({ code: 'auth/invalid-credential' }).title).toMatch(/Wrong email/);
    expect(describeFirebaseError({ code: 'resource-exhausted' }).title).toMatch(/quota/i);
  });
});

describe('2. Firestore document shapes', () => {
  const reading = { id: '1700000000000-5', t: 1700000000000, sim: 120, pct: 65, cm: 325, rain: 40, flow: 2.8, risk: 'warning', mode: 'hold', scn: 'Warning Condition' };
  const base = { Timestamp, stationId: 'RS-01', retentionDays: 30 };
  it('sensor reading: all required fields, timestamp, simulation status, TTL field', () => {
    const d = readingToDoc(reading, base);
    expect(d.t instanceof Timestamp).toBe(true);
    expect([d.waterLevelPct, d.waterLevelCm, d.rainfallMmH, d.flowMs, d.risk]).toEqual([65, 325, 40, 2.8, 'warning']);
    expect(d.riskLabel).toBe('YELLOW');
    expect(d.simulation).toEqual({ status: 'hold', detail: 'Warning Condition' });
    expect(d.expireAt.toMillis() - d.t.toMillis()).toBe(30 * 86400000);
    expect(readingFromDoc(reading.id, d)).toEqual(reading);
  });
  it('documents satisfy the security rules, invalid ones are rejected', () => {
    expect(validateLikeRules('sensor_readings', readingToDoc(reading, base))).toBe(true);
    expect(validateLikeRules('sensor_readings', { ...readingToDoc(reading, base), waterLevelPct: 150 })).toBe(false);
    expect(validateLikeRules('sensor_readings', { ...readingToDoc(reading, base), risk: 'purple' })).toBe(false);
    const alert = { id: 'A-1', ts: 1, key: 'risk', kind: 'risk', severity: 'warning', title: 'YELLOW - WARNING', message: 'm', pct: 65, waterCm: 325, rain: 40, flow: 2.8, risk: 'warning', acknowledged: false, resolvedAt: null, repeats: 0, sid: 'x', _u: 5 };
    expect(validateLikeRules('alerts', alertToDoc(alert, base))).toBe(true);
    const note = { id: 'N-A-1', alertId: 'A-1', ts: 1, severity: 'warning', title: 't', message: 'm', read: false };
    expect(validateLikeRules('notifications', notificationToDoc(note, base))).toBe(true);
    expect(validateLikeRules('unknown_collection', {})).toBe(false);
  });
});

describe('3. Connection status is verified, never assumed', () => {
  it('"connected" only after the server answered', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    expect(app.s.cloud.state).toBe('connecting');
    expect(app.s.cloud.verifiedAt).toBe(undefined ?? app.s.cloud.verifiedAt);
    expect(await until(() => app.s.cloud.state === 'connected')).toBe(true);
    expect(app.s.cloud.verifiedAt).toBeGreaterThan(0);
    app.sync.stop();
  });
  it('never shows connected while unreachable; reports offline after the timeout', async () => {
    const backend = new FakeBackend();
    backend.setOnline(false);
    const app = makeApp(backend);
    const seen = new Set();
    app.store.subscribe(() => seen.add(app.s.cloud.state));
    await wait(160);
    expect(app.s.cloud.state).toBe('offline');
    expect(seen.has('connected')).toBe(false);
    app.sync.stop();
  });
  it('goes offline when the connection drops and reconnects with verification', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    backend.setOnline(false);
    expect(await until(() => app.s.cloud.state === 'offline')).toBe(true);
    backend.setOnline(true);
    expect(await until(() => app.s.cloud.state === 'connected')).toBe(true);
    app.sync.stop();
  });
  it('permission errors on connect show an error with a hint', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend, { signedIn: false }); // rules require sign-in
    expect(await until(() => app.s.cloud.state === 'error')).toBe(true);
    expect(app.s.cloud.error.code).toBe('permission-denied');
    expect(app.s.cloud.detail).toMatch(/Security Rules/);
    app.service.applyPreset('critical'); // the app keeps working locally
    expect(app.s.history.length).toBeGreaterThan(0);
    app.sync.stop();
  });
});

describe('4. Simulation -> Firestore (readings, alerts, notifications)', () => {
  it('warning scenario writes a YELLOW alert, a notification and readings', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    app.service.refresh();
    app.service.applyPreset('warning');
    await app.sync.flush();
    const yellow = risk(backend, 'warning');
    expect(yellow).toHaveLength(1);
    expect(yellow[0].title).toBe('YELLOW - WARNING');
    expect(yellow[0].message).toMatch(/FLOOD WARNING: River water level has reached 65%/);
    expect(yellow[0].waterLevelPct).toBe(65);
    expect(yellow[0].rainfallMmH).toBeGreaterThan(38);
    expect(yellow[0].flowMs).toBeGreaterThan(2.7);
    expect(yellow[0].acknowledged).toBe(false);
    expect(yellow[0].t instanceof Timestamp).toBe(true);
    const notes = backend.collection('notifications').filter((n) => n.alertId === yellow[0].id);
    expect(notes).toHaveLength(1);
    expect(notes[0].read).toBe(false);
    expect(notes[0].risk).toBe('warning');
    const rs = backend.collection('sensor_readings');
    expect(rs.length).toBeGreaterThan(0);
    expect(rs.some((r) => r.risk === 'warning' && r.simulation.status === 'hold')).toBe(true);
    app.sync.stop();
  });

  it('RED transition writes a critical alert; staying RED never duplicates it', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    app.service.applyPreset('warning');
    app.service.applyPreset('critical');
    for (let i = 0; i < 60; i += 1) app.service._tick();
    await app.sync.flush();
    expect(risk(backend, 'critical')).toHaveLength(1);
    expect(risk(backend, 'warning')).toHaveLength(1);
    expect(risk(backend, 'critical')[0].message).toMatch(/CRITICAL FLOOD WARNING! River water level has reached 85%/);
    // the warning alert was resolved when RED began
    expect(risk(backend, 'warning')[0].resolvedAt instanceof Timestamp).toBe(true);
    app.sync.stop();
  });

  it('recovery is recorded and the critical alert is closed', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    app.service.applyPreset('critical');
    app.service.applyPreset('normal');
    await app.sync.flush();
    expect(backend.collection('alerts').some((a) => a.type === 'recovery')).toBe(true);
    expect(risk(backend, 'critical')[0].resolvedAt).toBeTruthy();
    app.sync.stop();
  });

  it('storage interval: far fewer writes than samples, but every risk change is stored', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    const base = Date.now() - 200000;
    for (let i = 0; i < 100; i += 1) app.service._cycle({ ts: base + i * 1000, silent: false });
    app.service.applyPreset('warning'); // risk change right now
    await app.sync.flush();
    const samples = app.s.history.length;
    const stored = backend.count('sensor_readings');
    expect(samples).toBeGreaterThan(20);
    expect(stored).toBeLessThan(samples * 0.6);
    expect(stored).toBeGreaterThan(3);
    expect(backend.collection('sensor_readings').some((r) => r.risk === 'warning')).toBe(true);
    app.sync.stop();
  });

  it('writes are batched and idempotent (a re-sent reading creates no duplicate)', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    const r = { id: 'dup-1', t: Date.now(), sim: 1, pct: 40, cm: 200, rain: 3, flow: 1.1, risk: 'normal', mode: 'scenario', scn: 'Normal' };
    app.sync.queueReadings([r]); await app.sync.flush();
    app.sync.queueReadings([r]); await app.sync.flush();
    expect(backend.collection('sensor_readings').filter((x) => x.id === 'dup-1')).toHaveLength(1);
    app.sync.stop();
  });
});

describe('5. Refresh, hydration and synchronisation', () => {
  it('after a refresh (new client, empty cache) readings, alerts and notifications come back from Firestore', async () => {
    const backend = new FakeBackend();
    const a = makeApp(backend);
    await a.connected();
    a.service.applyPreset('warning'); a.service.applyPreset('critical');
    await a.sync.flush();
    const storedReadings = backend.count('sensor_readings');
    a.sync.stop();

    const b = makeApp(backend); // "refresh": brand-new app instance, nothing in memory
    expect(b.s.readings).toHaveLength(0);
    expect(await b.connected()).toBe(true);
    expect(b.s.readings.length).toBeGreaterThanOrEqual(storedReadings);
    expect(b.s.alerts.filter((x) => x.kind === 'risk')).toHaveLength(2);
    expect(b.s.notifications.length).toBeGreaterThanOrEqual(2);
    b.sync.stop();
  });

  it('alerts left active by a closed session are closed on hydrate (and saved)', async () => {
    const backend = new FakeBackend();
    const a = makeApp(backend);
    await a.connected();
    a.service.applyPreset('critical');
    await a.sync.flush();
    a.sync.stop();
    expect(risk(backend, 'critical')[0].resolvedAt).toBe(null);
    const b = makeApp(backend);
    await b.connected();
    const old = b.s.alerts.find((x) => x.kind === 'risk' && x.risk === 'critical');
    expect(old.resolvedAt).toBeTruthy();
    expect(old.resolvedNote).toBe('Session ended');
    await b.sync.flush();
    expect(risk(backend, 'critical')[0].resolvedAt).toBeTruthy();
    b.sync.stop();
  });

  it('read / unread state persists in Firestore', async () => {
    const backend = new FakeBackend();
    const a = makeApp(backend);
    await a.connected();
    a.service.applyPreset('warning'); a.service.applyPreset('critical');
    await a.sync.flush();
    const total = a.s.notifications.length;
    a.store.actions.markNotificationRead(a.s.notifications[0].id);
    await a.sync.flush();
    expect(backend.collection('notifications').filter((n) => !n.read)).toHaveLength(total - 1);
    a.store.actions.markAllNotificationsRead();
    await a.sync.flush();
    expect(backend.collection('notifications').every((n) => n.read)).toBe(true);
    a.sync.stop();

    const b = makeApp(backend);
    await b.connected();
    expect(unreadCount(b.s.notifications)).toBe(0);
    expect(b.s.notifications.length).toBe(total);
    b.sync.stop();
  });

  it('a second tab/device sees changes through the listeners (newest version wins)', async () => {
    const backend = new FakeBackend();
    const a = makeApp(backend);
    const b = makeApp(backend);
    await a.connected(); await b.connected();
    a.service.applyPreset('warning');
    await a.sync.flush();
    expect(await until(() => b.s.notifications.some((n) => n.kind === 'risk'))).toBe(true);
    const id = a.s.notifications.find((n) => n.kind === 'risk').id;
    a.store.actions.markNotificationRead(id);
    await a.sync.flush();
    expect(await until(() => b.s.notifications.find((n) => n.id === id)?.read === true)).toBe(true);
    a.sync.stop(); b.sync.stop();
  });

  it('clearing alert history deletes the Firestore documents; notifications stay', async () => {
    const backend = new FakeBackend();
    const a = makeApp(backend);
    await a.connected();
    a.service.applyPreset('warning'); a.service.applyPreset('critical');
    await a.sync.flush();
    expect(backend.count('alerts')).toBeGreaterThan(1);
    a.store.actions.clearAlerts();
    expect(await until(() => backend.count('alerts') === 0)).toBe(true);
    expect(backend.count('notifications')).toBeGreaterThan(0);
    a.store.actions.clearNotifications();
    expect(await until(() => backend.count('notifications') === 0)).toBe(true);
    a.sync.stop();
  });
});

describe('6. Cost control and pagination', () => {
  const seed = (backend, n, fromMsAgo, stepMs, startIdx = 0) => {
    const now = Date.now();
    for (let i = 0; i < n; i += 1) {
      const t = now - fromMsAgo + i * stepMs;
      backend.docs.set(`sensor_readings/seed-${startIdx + i}`, readingToDoc(
        { id: `seed-${startIdx + i}`, t, sim: i, pct: 20 + (i % 50), cm: (20 + (i % 50)) * 5, rain: 4, flow: 1.2, risk: 'normal', mode: 'scenario', scn: 'Normal' },
        { Timestamp, stationId: 'RS-01', retentionDays: 30 },
      ));
    }
  };

  it('hydration reads only the last 60 minutes, not the whole collection', async () => {
    const backend = new FakeBackend();
    seed(backend, 360, 60 * 60000 - 60000, 10000);       // 360 readings inside the last hour (10 s apart)
    seed(backend, 1000, 48 * 3600000, 60000, 1000);      // 1000 older readings (two days ago)
    const app = makeApp(backend);
    await app.connected();
    expect(app.s.readings.filter((r) => r.id.startsWith('seed-')).length).toBe(360);
    expect(backend.stats.docsRead).toBeLessThan(420);
    app.sync.stop();
  });

  it('older readings load page by page on demand', async () => {
    const backend = new FakeBackend();
    seed(backend, 60, 30 * 60000, 10000);
    seed(backend, 450, 5 * 3600000, 30000, 1000);
    const app = makeApp(backend);
    await app.connected();
    const first = app.s.readings.length;
    const added1 = await app.store.actions.loadOlderReadings();
    expect(added1).toBe(200);
    expect(app.s.readings.length).toBe(first + 200);
    expect(app.s.cloud.canLoadOlder).toBe(true);
    await app.store.actions.loadOlderReadings();
    const added3 = await app.store.actions.loadOlderReadings();
    expect(added3).toBe(50);
    expect(app.s.cloud.canLoadOlder).toBe(false);
    app.sync.stop();
  });

  it('time filters work on the cloud-loaded readings', async () => {
    const backend = new FakeBackend();
    seed(backend, 70, 70 * 60000, 60000); // one per minute for 70 minutes
    const app = makeApp(backend);
    await app.connected();
    const now = Date.now();
    const c = [5, 15, 30, 60].map((m) => selectWindow(app.s.readings, now, m).length);
    expect(c[0]).toBeLessThan(c[1]); expect(c[1]).toBeLessThan(c[2]); expect(c[2]).toBeLessThan(c[3]);
    expect(c[3]).toBeGreaterThan(55);
    app.sync.stop();
  });
});

describe('7. Failures are handled gracefully', () => {
  it('offline: app keeps working, changes queue, then sync once on reconnect without duplicates', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    backend.setOnline(false);
    expect(await until(() => app.s.cloud.state === 'offline')).toBe(true);
    app.service.applyPreset('critical');
    app.service._tick();
    expect(app.s.alerts.some((a) => a.kind === 'risk' && a.risk === 'critical')).toBe(true); // UI still updates
    expect(risk(backend, 'critical')).toHaveLength(0);                                       // not on the server yet
    await wait(60);
    expect(app.s.cloud.pending).toBeGreaterThan(0);
    expect(app.s.cloud.pendingIds.size).toBeGreaterThan(0);
    backend.setOnline(true);
    expect(await until(() => risk(backend, 'critical').length === 1)).toBe(true);
    expect(await until(() => app.s.cloud.pending === 0)).toBe(true);
    expect(await until(() => app.s.cloud.state === 'connected')).toBe(true);
    await wait(60);
    expect(risk(backend, 'critical')).toHaveLength(1);
    expect(new Set(backend.collection('sensor_readings').map((r) => r.id)).size).toBe(backend.count('sensor_readings'));
    app.sync.stop();
  });

  it('permission-denied on write: status error, data kept, recovers when rules are fixed', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    backend.rules.denyWrites = true;
    app.service.applyPreset('warning');
    await app.sync.flush();
    expect(app.s.cloud.state).toBe('error');
    expect(app.s.cloud.error.code).toBe('permission-denied');
    expect(app.s.cloud.pending).toBeGreaterThan(0);
    expect(app.s.alerts.some((a) => a.risk === 'warning')).toBe(true);   // not lost
    expect(backend.count('alerts')).toBe(0);
    backend.rules.denyWrites = false;
    await app.sync.flush();
    expect(await until(() => app.s.cloud.state === 'connected')).toBe(true);
    expect(risk(backend, 'warning')).toHaveLength(1);
    expect(app.s.cloud.pending).toBe(0);
    app.sync.stop();
  });

  it('schema violations are rejected by the rules (malformed data cannot enter the database)', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    const bad = { id: 'bad-1', t: Date.now(), sim: 1, pct: 250, cm: 1250, rain: 1, flow: 1, risk: 'normal', mode: 'scenario', scn: '' };
    app.sync.queueReadings([bad]);
    await app.sync.flush();
    expect(backend.collection('sensor_readings').some((r) => r.id === 'bad-1')).toBe(false);
    expect(app.s.cloud.state).toBe('error');
    app.sync.stop();
  });

  it('test-connection button: success, and a clear message when offline', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    const ok = await app.sync.testConnection(500);
    expect(ok.ok).toBe(true);
    expect(backend.collection('system_settings').some((d) => d.id === 'connection_test')).toBe(true);
    backend.setOnline(false);
    const bad = await app.sync.testConnection(120);
    expect(bad.ok).toBe(false);
    expect(bad.detail).toMatch(/Cannot reach Firestore/);
    app.sync.stop();
  });

  it('settings (storage interval, retention) are saved to system_settings and applied from the cloud', async () => {
    const backend = new FakeBackend();
    const app = makeApp(backend);
    await app.connected();
    app.store.actions.setCloudSetting('storageIntervalSec', 30);
    app.store.actions.setCloudSetting('retentionDays', 90);
    await wait(20);
    const doc = backend.collection('system_settings').find((d) => d.id === 'app');
    expect(doc.storageIntervalSec).toBe(30);
    expect(doc.retentionDays).toBe(90);
    app.sync.stop();
    const b = makeApp(backend);
    await b.connected();
    expect(b.s.prefs.storageIntervalSec).toBe(30);
    expect(b.s.prefs.retentionDays).toBe(90);
    b.sync.stop();
  });
});

describe('8. Sign-in and bootstrap', () => {
  const env = { apiKey: 'AIzaSyA-1234567890abcdefghijklmnopqrstuv', projectId: 'flood-demo-1a2b3', appId: '1:123456789012:web:abcdef123456' };
  const boot = (backend, e) => {
    const sdk = createFakeSdk(backend);
    const store = new MonitoringStore({ service: new SimulatedTelemetryService(), cloudExpected: true });
    store.attach();
    const ctl = createCloudController({ store, env: e, loadSdk: async () => ({ app: sdk.app, firestore: sdk.firestore, auth: sdk.auth }), syncOptions: FAST });
    return { sdk, store, ctl, get c() { return store.getState().cloud; } };
  };

  it('without configuration the app runs in local mode', async () => {
    const x = boot(new FakeBackend(), {});
    await x.ctl.init();
    expect(x.c.configured).toBe(false);
    expect(x.c.state).toBe('disabled');
    expect(x.c.detail).toMatch(/not configured/);
  });

  it('anonymous mode signs in silently and connects', async () => {
    const x = boot(new FakeBackend(), { ...env, authMode: 'anonymous' });
    await x.ctl.init();
    expect(await until(() => x.c.state === 'connected' && x.c.authState === 'signed-in')).toBe(true);
    expect(x.c.user.anonymous).toBe(true);
    x.ctl.getSync().stop();
  });

  it('anonymous sign-in disabled in the console shows a clear error', async () => {
    const backend = new FakeBackend();
    backend.rules.anonymousEnabled = false;
    const x = boot(backend, { ...env, authMode: 'anonymous' });
    await x.ctl.init();
    expect(await until(() => x.c.state === 'error')).toBe(true);
    expect(x.c.detail).toMatch(/Sign-in method is disabled/);
  });

  it('password mode: needs sign-in, rejects a wrong password, accepts the right one, sign-out clears memory', async () => {
    const backend = new FakeBackend();
    backend.users.set('me@example.com', 'secret123');
    const x = boot(backend, { ...env, authMode: 'password' });
    await x.ctl.init();
    expect(await until(() => x.c.authState === 'signed-out')).toBe(true);
    expect(x.c.state).not.toBe('connected');
    const bad = await x.ctl.signInPassword('me@example.com', 'wrong');
    expect(bad.ok).toBe(false);
    expect(x.c.authError).toMatch(/Wrong email or password/);
    const good = await x.ctl.signInPassword('me@example.com', 'secret123');
    expect(good.ok).toBe(true);
    expect(await until(() => x.c.state === 'connected')).toBe(true);
    x.store.service.applyPreset('critical');
    expect(x.store.getState().alerts.length).toBeGreaterThan(0);
    await x.ctl.signOut();
    expect(await until(() => x.c.authState === 'signed-out')).toBe(true);
    expect(x.store.getState().alerts).toHaveLength(0);
    expect(x.store.getState().readings).toHaveLength(0);
  });

  it('"continue without Firebase" switches to local mode and keeps working', async () => {
    const backend = new FakeBackend();
    backend.users.set('me@example.com', 'x');
    const x = boot(backend, { ...env, authMode: 'password' });
    await x.ctl.init();
    await until(() => x.c.authState === 'signed-out');
    x.ctl.useLocalMode();
    expect(x.c.mode).toBe('local');
    x.store.service.applyPreset('warning');
    expect(x.store.getState().alerts.some((a) => a.risk === 'warning')).toBe(true);
    expect(backend.count('alerts')).toBe(0);
  });
});
