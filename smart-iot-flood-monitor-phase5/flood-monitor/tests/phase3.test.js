import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getRiskLevel } from '../src/lib/constants';
import { AlertEngine } from '../src/lib/alertEngine';
import { applyOps } from '../src/lib/alertOps';
import { riskAlertText } from '../src/lib/alertMessages';
import { SimulatedTelemetryService } from '../src/services/telemetryService';
import { PRESETS } from '../src/simulation/presets';

// The virtual sensor uses Math.random (noise, occasional bad echoes). With the alert cooldown switched off
// in this harness, a rare bad-echo packet (about 1 run in 600) made "Test 7" fail at random.
// A seeded generator makes every run identical, so a failure always means a real bug.
beforeEach(() => {
  let seed = 123456789;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 1664525 + 1013904223) % 4294967296; // small LCG
    return seed / 4294967296;
  });
});
afterEach(() => vi.restoreAllMocks());

/** Service + alert engine wired exactly like MonitoringContext does. */
function harness({ cooldownSimSec = 0 } = {}) {
  const service = new SimulatedTelemetryService();
  const engine = new AlertEngine({ cooldownSimSec });
  const h = { service, engine, alerts: [], last: null, packets: 0 };
  service.on('packets', (ps) => {
    ps.forEach((p) => {
      h.last = p;
      h.packets += 1;
      h.alerts = applyOps(h.alerts, engine.processPacket(p));
    });
  });
  h.setLevel = (pct, rain = 20, flow = 2) => service.applyReadings({ levelPct: pct, rainMmH: rain, flowMs: flow }, 'manual');
  h.tick = (n = 1) => { for (let i = 0; i < n; i += 1) service._tick(); };
  h.risk = () => getRiskLevel(h.last.water.percentage);
  h.floodAlerts = () => h.alerts.filter((a) => a.kind === 'risk');
  h.activeFlood = () => h.floodAlerts().filter((a) => !a.resolvedAt);
  return h;
}

const fakePacket = (pct, ts) => ({
  ts, simTimeSec: ts / 1000,
  water: { heightCm: pct * 5, percentage: pct, sensorStatus: 'OK' },
  rain: { intensityMmH: 5 }, flow: { speedMs: 1.2 },
});

describe('Classification thresholds (exact)', () => {
  it('boundaries', () => {
    expect(getRiskLevel(0).colorName).toBe('GREEN');
    expect(getRiskLevel(49.9).colorName).toBe('GREEN');
    expect(getRiskLevel(50).colorName).toBe('YELLOW');
    expect(getRiskLevel(75).colorName).toBe('YELLOW');
    expect(getRiskLevel(75.1).colorName).toBe('RED');
    expect(getRiskLevel(100).colorName).toBe('RED');
  });
});

describe('Phase 3 required tests (through the simulated ESP32 pipeline)', () => {
  it('Test 1: 30% -> GREEN', () => {
    const h = harness();
    h.setLevel(30);
    expect(h.last.water.percentage).toBe(30);
    expect(h.risk().colorName).toBe('GREEN');
    expect(h.floodAlerts()).toHaveLength(0);
  });

  it('Test 2: 50% -> YELLOW', () => {
    const h = harness();
    h.setLevel(50);
    expect(h.last.water.percentage).toBe(50);
    expect(h.risk().colorName).toBe('YELLOW');
  });

  it('Test 3: 65% -> YELLOW with the exact warning text', () => {
    const h = harness();
    h.setLevel(65);
    expect(h.risk().colorName).toBe('YELLOW');
    const a = h.activeFlood()[0];
    expect(a.severity).toBe('warning');
    expect(a.message).toBe('FLOOD WARNING: River water level has reached 65%. Please remain alert and monitor the situation.');
  });

  it('Test 4: 75% -> YELLOW (75 is still yellow)', () => {
    const h = harness();
    h.setLevel(75);
    expect(h.last.water.percentage).toBe(75);
    expect(h.risk().colorName).toBe('YELLOW');
  });

  it('Test 5: 85% -> RED with the exact critical text, recorded in history', () => {
    const h = harness();
    h.setLevel(85);
    expect(h.risk().colorName).toBe('RED');
    const a = h.activeFlood()[0];
    expect(a.severity).toBe('critical');
    expect(a.message).toBe('CRITICAL FLOOD WARNING! River water level has reached 85%. Immediate precautions are advised for vulnerable areas.');
    expect(h.alerts.includes(a)).toBe(true);
  });

  it('Test 6: 85% -> 30% returns to GREEN with recovery recorded', () => {
    const h = harness();
    h.setLevel(85);
    h.setLevel(30);
    expect(h.risk().colorName).toBe('GREEN');
    expect(h.activeFlood()).toHaveLength(0);
    expect(h.alerts.filter((a) => a.kind === 'recovery').length).toBe(1);
  });

  it('Test 6b: natural recovery RED -> YELLOW -> GREEN', () => {
    const h = harness();
    h.setLevel(85);
    h.service.setSpeed(10);
    h.service.setScenario('recession'); // releases the hold, physics drains the river
    const seen = new Set();
    for (let i = 0; i < 200 && h.risk().colorName !== 'GREEN'; i += 1) { h.tick(); seen.add(h.risk().colorName); }
    expect(h.risk().colorName).toBe('GREEN');
    expect(seen.has('YELLOW')).toBe(true);
    expect(h.activeFlood()).toHaveLength(0);
    expect(h.alerts.filter((a) => a.kind === 'recovery').length).toBe(2);
  });

  it('Test 7: 85% held for many updates -> no duplicate alerts', () => {
    const h = harness();
    h.setLevel(85);
    h.tick(60); // many simulation updates at 85%
    expect(h.packets).toBeGreaterThan(30);
    expect(h.last.water.percentage).toBe(85);
    expect(h.floodAlerts().filter((a) => a.severity === 'critical')).toHaveLength(1);
    expect(h.floodAlerts()).toHaveLength(1);
  });
});

describe('Alert engine behaviour', () => {
  it('warning and critical are separate transitions, each alerting once', () => {
    const h = harness();
    h.setLevel(65); h.tick(10); h.setLevel(85); h.tick(10);
    expect(h.floodAlerts().map((a) => a.severity).sort()).toEqual(['critical', 'warning']);
    expect(h.activeFlood()).toHaveLength(1); // the warning was resolved by the escalation
  });

  it('cooldown: flapping across the 50% line does not create duplicates', () => {
    const e = new AlertEngine({ cooldownSimSec: 15 });
    let alerts = [];
    const feed = (pct, ts) => { alerts = applyOps(alerts, e.processPacket(fakePacket(pct, ts))); };
    feed(30, 0); feed(51, 1000); feed(49, 2000); feed(51, 3000); feed(49, 4000); feed(51, 5000);
    const risk = alerts.filter((a) => a.kind === 'risk');
    expect(risk).toHaveLength(1);
    expect(risk[0].resolvedAt).toBe(null); // active again after the last re-entry
    expect(risk[0].repeats).toBe(2);
    expect(e.suppressed).toBeGreaterThan(0);
  });

  it('cooldown expires: a later re-entry creates a new alert', () => {
    const e = new AlertEngine({ cooldownSimSec: 15 });
    let alerts = [];
    const feed = (pct, ts) => { alerts = applyOps(alerts, e.processPacket(fakePacket(pct, ts))); };
    feed(30, 0); feed(60, 1000); feed(30, 2000); feed(60, 60000);
    expect(alerts.filter((a) => a.kind === 'risk')).toHaveLength(2);
  });

  it('message text for the warning example and the critical example', () => {
    expect(riskAlertText(getRiskLevel(65), 65)).toBe('FLOOD WARNING: River water level has reached 65%. Please remain alert and monitor the situation.');
    expect(riskAlertText(getRiskLevel(85), 85)).toBe('CRITICAL FLOOD WARNING! River water level has reached 85%. Immediate precautions are advised for vulnerable areas.');
  });

  it('every alert carries a timestamp', () => {
    const h = harness();
    h.setLevel(85);
    expect(h.alerts.every((a) => typeof a.ts === 'number' && a.ts > 0)).toBe(true);
  });
});

describe('Simulation control', () => {
  it('quick scenarios update every reading immediately and consistently', () => {
    const h = harness();
    for (const p of Object.values(PRESETS)) {
      h.service.applyPreset(p.id);
      expect(h.last.water.percentage).toBe(p.levelPct);
      expect(h.last.flow.speedMs).toBeCloseTo(p.flowMs, 1);
      expect(Math.abs(h.last.rain.intensityMmH - p.rainMmH) / p.rainMmH).toBeLessThan(0.1);
      expect(h.risk().colorName).toBe(p.expected);
      expect(h.service.getHistory().at(-1)).toEqual(h.last); // history/graphs see the same packet
    }
  });

  it('monitoring frequency increases with risk', () => {
    const h = harness();
    h.setLevel(30);
    expect(h.service.getState().monitoring.intervalSec).toBe(4);
    h.setLevel(65);
    h.tick(1);
    expect(h.service.getState().monitoring.intervalSec).toBe(2);
    h.setLevel(85);
    h.tick(1);
    expect(h.service.getState().monitoring.intervalSec).toBe(1);
  });

  it('pause freezes updates, resume continues, reset restores normal', () => {
    const h = harness();
    h.tick(8);
    const before = h.packets;
    h.service.setPaused(true);
    h.tick(10);
    expect(h.packets).toBe(before);
    h.service.setPaused(false);
    h.tick(8);
    expect(h.packets).toBeGreaterThan(before);
    h.setLevel(85);
    h.service.reset();
    expect(h.service.getState().mode).toBe('scenario');
    expect(getRiskLevel(h.service.getHistory().at(-1).water.percentage).colorName).toBe('GREEN');
  });

  it('automatic flood event: gradual rise to RED, then recovery to GREEN, no jumps', () => {
    const h = harness();
    h.service.setSpeed(1);
    h.service.startAuto();
    const seen = [];
    let prev = null;
    let maxStep = 0;
    for (let i = 0; i < 2000 && h.service.getState().mode === 'auto'; i += 1) {
      h.tick();
      if (h.last !== prev) {
        if (prev) {
          const steps = Math.max(1, (h.last.simTimeSec - prev.simTimeSec) / 30);
          maxStep = Math.max(maxStep, Math.abs(h.last.water.heightCm - prev.water.heightCm) / steps);
        }
        prev = h.last;
        const c = h.risk().colorName;
        if (seen.at(-1) !== c) seen.push(c);
      }
    }
    h.tick(30);
    expect(seen).toContain('YELLOW');
    expect(seen).toContain('RED');
    expect(seen.at(-1)).toBe('GREEN');
    expect(maxStep).toBeLessThan(22); // cm per 30 s physics step: gradual, not random
    expect(h.service.getState().sequence.active).toBe(false);
  });
});
