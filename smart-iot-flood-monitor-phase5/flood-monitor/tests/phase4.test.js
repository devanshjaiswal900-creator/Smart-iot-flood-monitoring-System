import { describe, it, expect } from 'vitest';
import { MonitoringStore } from '../src/store/monitoringStore';
import { SimulatedTelemetryService } from '../src/services/telemetryService';
import { selectWindow, queryReadings, paginate, downsample, withGaps, riskDistribution, validateReadings } from '../src/lib/readings';
import { computeTrend, trendPoints } from '../src/lib/trend';
import { filterAlerts } from '../src/lib/alertFilter';
import { unreadCount } from '../src/lib/notifications';
import { loadItem, saveItem } from '../src/lib/storage';

// ---------- fake localStorage ----------
class FakeStorage {
  constructor({ quota = Infinity } = {}) { this.map = new Map(); this.quota = quota; this.writes = 0; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) {
    if (String(v).length > this.quota) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    this.writes += 1; this.map.set(k, String(v));
  }
  removeItem(k) { this.map.delete(k); }
}
const install = (ls) => Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });

function boot(ls = new FakeStorage()) {
  install(ls);
  const service = new SimulatedTelemetryService();
  const store = new MonitoringStore({ service });
  store.attach();
  service.refresh(); // first reading
  const h = { ls, service, store, get s() { return store.getState(); } };
  h.tick = (n = 1) => { for (let i = 0; i < n; i += 1) service._tick(); };
  h.alertsOf = (kind) => h.s.alerts.filter((a) => a.kind === kind);
  return h;
}

const reading = (t, pct, risk = 'normal', extra = {}) => ({
  id: `${t}-1`, t, sim: t / 1000, pct, cm: pct * 5, rain: 5, flow: 1.2, risk, ...extra,
});

describe('1. readings come from the simulation and stay in sync with the dashboard', () => {
  it('every stored reading matches a real packet; latest values agree', () => {
    const h = boot();
    h.service.setScenario('heavy'); h.tick(40);
    const last = h.s.history.at(-1);
    const r = h.s.readings.at(-1);
    expect(h.s.readings.length).toBeGreaterThan(5);
    expect(r.pct).toBe(last.water.percentage);
    expect(r.cm).toBe(last.water.heightCm);
    expect(r.rain).toBe(last.rain.intensityMmH);
    expect(r.flow).toBe(last.flow.speedMs);
    const ids = new Set(h.s.readings.map((x) => x.id));
    expect(ids.size).toBe(h.s.readings.length); // no duplicate records
  });

  it('a reading is stored exactly once, even if the same packet is delivered again', () => {
    const h = boot();
    h.tick(10);
    const n = h.s.readings.length;
    const again = h.s.history.at(-1);
    h.store._onPackets([again, again]);
    expect(h.s.readings.length).toBe(n);
    h.service.applyPreset('critical'); h.tick(20);
    expect(h.s.readings.length).toBeGreaterThan(n + 15); // steady values still produce readings
    expect(new Set(h.s.readings.map((r) => r.id)).size).toBe(h.s.readings.length);
  });
});

describe('2. alerts and notifications (Phase 3 logic feeds Phase 4 UI)', () => {
  it('warning scenario -> YELLOW alert + unread notification', () => {
    const h = boot();
    h.service.applyPreset('warning');
    const risk = h.alertsOf('risk');
    expect(risk).toHaveLength(1);
    expect(risk[0].risk).toBe('warning');
    expect(risk[0].flow).toBeCloseTo(2.8, 1);
    const note = h.s.notifications.find((n) => n.alertId === risk[0].id);
    expect(note.read).toBe(false);
    expect(note.message).toBe(risk[0].message);
    expect(unreadCount(h.s.notifications)).toBe(h.s.notifications.length); // all new ones are unread
  });

  it('critical scenario -> RED alert; staying critical creates no duplicates', () => {
    const h = boot();
    h.service.applyPreset('warning');
    h.service.applyPreset('critical');
    h.tick(60);
    const crit = h.alertsOf('risk').filter((a) => a.risk === 'critical');
    expect(crit).toHaveLength(1);
    expect(h.alertsOf('risk')).toHaveLength(2);
    expect(h.s.notifications.filter((n) => n.kind === 'risk' && n.risk === 'critical')).toHaveLength(1);
  });

  it('unread count, mark read, mark all, open, dismiss, clear', () => {
    const h = boot();
    h.service.applyPreset('warning'); h.service.applyPreset('critical'); h.service.applyPreset('normal');
    const total = h.s.notifications.length;
    expect(total).toBeGreaterThan(2);
    expect(unreadCount(h.s.notifications)).toBe(total);
    const a = h.s.notifications[0];
    h.store.actions.markNotificationRead(a.id);
    expect(unreadCount(h.s.notifications)).toBe(total - 1);
    h.store.actions.openNotification(h.s.notifications[1].id);
    expect(h.s.selectedNotificationId).toBe(h.s.notifications[1].id);
    expect(unreadCount(h.s.notifications)).toBe(total - 2);
    h.store.actions.markAllNotificationsRead();
    expect(unreadCount(h.s.notifications)).toBe(0);
    h.store.actions.dismissNotification(a.id);
    expect(h.s.notifications).toHaveLength(total - 1);
    h.store.actions.clearNotifications();
    expect(h.s.notifications).toHaveLength(0);
    expect(h.s.alerts.length).toBeGreaterThan(0); // alert history is separate
  });
});

describe('3. alert history search / filter / sort / clear', () => {
  const mk = () => {
    const h = boot();
    h.service.applyPreset('warning'); h.service.applyPreset('critical'); h.service.applyPreset('normal');
    return h;
  };
  it('risk filter GREEN / YELLOW / RED', () => {
    const { s } = mk();
    expect(filterAlerts(s.alerts, { risk: 'warning' }).every((a) => a.risk === 'warning')).toBe(true);
    expect(filterAlerts(s.alerts, { risk: 'critical' }).filter((a) => a.kind === 'risk')).toHaveLength(1);
    expect(filterAlerts(s.alerts, { risk: 'normal' }).some((a) => a.kind === 'recovery')).toBe(true);
    expect(filterAlerts(s.alerts, { risk: 'all' }).length).toBe(s.alerts.length);
  });
  it('search by message text, id and risk name', () => {
    const { s } = mk();
    expect(filterAlerts(s.alerts, { query: 'CRITICAL FLOOD WARNING' }).length).toBe(1);
    expect(filterAlerts(s.alerts, { query: s.alerts[0].id.toLowerCase() })).toHaveLength(1);
    expect(filterAlerts(s.alerts, { query: 'yellow' }).length).toBeGreaterThan(0);
    expect(filterAlerts(s.alerts, { query: 'no such text' })).toHaveLength(0);
  });
  it('sort newest / oldest', () => {
    const alerts = [{ id: 'a', ts: 1, severity: 'warning', title: 't', message: 'm' }, { id: 'b', ts: 3, severity: 'warning', title: 't', message: 'm' }, { id: 'c', ts: 2, severity: 'warning', title: 't', message: 'm' }];
    expect(filterAlerts(alerts, { sort: 'newest' }).map((a) => a.id)).toEqual(['b', 'c', 'a']);
    expect(filterAlerts(alerts, { sort: 'oldest' }).map((a) => a.id)).toEqual(['a', 'c', 'b']);
  });
  it('clear alert history empties it and persists', () => {
    const h = mk();
    h.store.actions.clearAlerts();
    expect(h.s.alerts).toHaveLength(0);
    h.store.flush();
    expect(loadItem('alerts').data).toEqual([]);
  });
});

describe('4. time filters', () => {
  const now = 10_000_000;
  const rows = Array.from({ length: 70 }, (_, i) => reading(now - (69 - i) * 60_000, 20 + i)); // one per minute, 70 min
  it('5 / 15 / 30 / 60 minutes return different, growing sets', () => {
    const c = [5, 15, 30, 60].map((m) => selectWindow(rows, now, m).length);
    expect(c).toEqual([6, 16, 31, 61]);
    expect(selectWindow(rows, now, 0)).toHaveLength(70);
    expect(selectWindow(rows, now, 5).every((r) => r.t >= now - 5 * 60_000)).toBe(true);
  });
  it('historical table: sort, risk filter, pagination', () => {
    const mixed = rows.map((r, i) => ({ ...r, risk: i % 2 ? 'warning' : 'normal' }));
    const newest = queryReadings(mixed, { nowMs: now, sort: 'newest' });
    const oldest = queryReadings(mixed, { nowMs: now, sort: 'oldest' });
    expect(newest[0].t).toBeGreaterThan(newest[1].t);
    expect(oldest[0].t).toBeLessThan(oldest[1].t);
    expect(queryReadings(mixed, { nowMs: now, risk: 'warning' }).every((r) => r.risk === 'warning')).toBe(true);
    const pg = paginate(newest, 3, 25);
    expect(pg.items).toHaveLength(20);
    expect(pg.pages).toBe(3);
    expect(paginate(newest, 99, 25).page).toBe(3);
  });
});

describe('5. analytics maths', () => {
  it('trend: rising / falling / stable from real simulation readings', () => {
    const h = boot();
    h.service.applyPreset('normal');
    h.service.setScenario('heavy'); h.tick(30);
    expect(computeTrend(trendPoints(h.s.history)).direction).toBe('rising');
    h.service.setScenario('recession'); h.tick(30);
    const falling = computeTrend(trendPoints(h.s.history));
    expect(['falling', 'stable']).toContain(falling.direction);
    h.service.applyPreset('warning'); h.tick(20);
    expect(computeTrend(trendPoints(h.s.history)).direction).toBe('stable');
  });
  it('risk distribution is time weighted', () => {
    const rs = [reading(0, 10, 'normal'), reading(30000, 60, 'warning'), reading(60000, 90, 'critical')];
    const d = riskDistribution(rs, 90000);
    expect(d.ms.normal).toBe(30000); expect(d.ms.warning).toBe(30000); expect(d.ms.critical).toBe(30000);
  });
  it('downsampling keeps the newest point; long silences break chart lines', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ t: i * 1000 }));
    const ds = downsample(rows, 200);
    expect(ds.length).toBeLessThan(260);
    expect(ds.at(-1)).toBe(rows.at(-1));
    const gapped = withGaps([{ t: 0 }, { t: 1000 }, { t: 500000 }]);
    expect(gapped).toHaveLength(4);
    expect(gapped[2].level).toBe(null);
  });
});

describe('6. persistence (localStorage)', () => {
  it('readings, alerts, notifications and preferences survive a "refresh"', () => {
    const a = boot();
    a.service.applyPreset('warning'); a.tick(10); a.service.applyPreset('critical'); a.tick(5);
    a.store.actions.markNotificationRead(a.s.notifications.at(-1).id);
    a.store.actions.setPref('analyticsRange', 30);
    a.store.actions.setPref('historySort', 'oldest');
    a.store.actions.setSpeed(5);
    a.store.flush();
    const saved = { readings: a.s.readings.length, alerts: a.s.alerts.length, notes: a.s.notifications.length, unread: unreadCount(a.s.notifications) };

    // "refresh": brand-new service + store reading the same storage
    const b = boot(a.ls);
    expect(b.s.storage.restored.readings).toBe(saved.readings);
    expect(b.s.storage.restored.alerts).toBe(saved.alerts);
    expect(b.s.notifications.length).toBeGreaterThanOrEqual(saved.notes);
    expect(unreadCount(b.s.notifications)).toBe(saved.unread); // read/unread persisted
    expect(b.s.prefs.analyticsRange).toBe(30);
    expect(b.s.prefs.historySort).toBe('oldest');
    expect(b.s.prefs.simSpeed).toBe(5);
    expect(b.service.getState().speed).toBe(5);
    expect(b.s.readings.length).toBeGreaterThan(saved.readings - 1);
    expect(b.s.alerts.filter((x) => !x.resolvedAt && x.severity !== 'info')).toHaveLength(0); // old active alerts were closed
  });

  it('alerts left active by the previous session are closed on restore', () => {
    const a = boot();
    a.service.applyPreset('critical'); a.store.flush();
    expect(a.s.alerts.some((x) => !x.resolvedAt && x.kind === 'risk')).toBe(true);
    const b = boot(a.ls);
    const old = b.s.alerts.filter((x) => x.kind === 'risk' && x.resolvedNote === 'Session ended');
    expect(old.length).toBeGreaterThan(0);
  });

  it('corrupted data is discarded safely and reported', () => {
    const ls = new FakeStorage();
    ls.setItem('floodmon.readings', '{not json');
    ls.setItem('floodmon.alerts', JSON.stringify({ v: 2, savedAt: 1, data: 'oops' }));
    ls.setItem('floodmon.notifications', JSON.stringify({ v: 99, data: [] }));
    ls.setItem('floodmon.prefs', JSON.stringify({ v: 2, data: { analyticsRange: 7, historySort: 'sideways' } }));
    const h = boot(ls);
    expect(h.s.storage.notices.filter((n) => n.id.startsWith('corrupt')).length).toBeGreaterThanOrEqual(3);
    expect(h.s.alerts).toHaveLength(0);
    expect(h.s.prefs.analyticsRange).toBe(15); // invalid values replaced by defaults
    expect(h.s.history.length).toBeGreaterThan(0); // app keeps running
  });

  it('partially invalid readings are cleaned, mostly invalid ones rejected', () => {
    const good = reading(1000, 40);
    expect(validateReadings([good, { id: 'x' }, null, reading(1000, 41, 'weird')])).toBe(null);
    expect(validateReadings([good, reading(2000, 50), reading(3000, 60), { id: 'bad' }])).toHaveLength(3);
    expect(validateReadings([])).toEqual([]);
  });

  it('works when localStorage is unavailable', () => {
    Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('blocked'); }, configurable: true });
    const service = new SimulatedTelemetryService();
    const store = new MonitoringStore({ service });
    store.attach(); service.refresh(); service.applyPreset('critical');
    store.flush();
    expect(store.getState().storage.notices.some((n) => n.id === 'unavailable')).toBe(true);
    expect(store.getState().alerts.length).toBeGreaterThan(0);
    expect(saveItem('x', 1).ok).toBe(false);
    install(new FakeStorage());
  });

  it('a full storage trims old readings instead of failing', () => {
    const h = boot(new FakeStorage({ quota: 3000 }));
    h.service.setScenario('heavy'); h.tick(80);
    const before = h.s.readings.length;
    h.store.flush();
    expect(h.s.readings.length).toBeLessThan(before);
    expect(h.s.storage.notices.some((n) => n.id === 'quota')).toBe(true);
    expect(h.s.history.length).toBeGreaterThan(0);
  });

  it('unchanged data is not written again', () => {
    const h = boot();
    h.service.applyPreset('warning'); h.tick(3);
    h.store.flush();
    const w = h.store.writers.readings.stats.writes;
    const raw = h.ls.writes;
    h.store.flush(); h.store.flush();
    expect(h.store.writers.readings.stats.writes).toBe(w);
    expect(h.ls.writes).toBe(raw);
  });
});

describe('7. earlier phases still work through the store', () => {
  it('simulation controls, reset and connection alerts', () => {
    const h = boot();
    h.service.setPaused(true);
    const n = h.s.history.length; h.tick(10);
    expect(h.s.history.length).toBe(n);
    h.service.setPaused(false);
    h.service.applyPreset('critical');
    h.service.reset();
    expect(h.s.controls.mode).toBe('scenario');
    expect(h.s.history.length).toBeGreaterThan(0);
    expect(h.s.alerts.filter((a) => a.kind === 'risk' && !a.resolvedAt)).toHaveLength(0);
    h.store.actions.setNetworkState('offline');
    h.store.tick(Date.now());
    expect(h.s.alerts.some((a) => a.key === 'network' && !a.resolvedAt)).toBe(true);
    h.store.actions.setNetworkState('online');
    h.store.tick(Date.now() + 1000);
    expect(h.s.alerts.some((a) => a.key === 'network' && !a.resolvedAt)).toBe(false);
  });
});
