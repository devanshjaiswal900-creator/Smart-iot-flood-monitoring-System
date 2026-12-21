import { ALERT_COOLDOWN_SIM_SEC, RISK_LEVELS, getRiskLevel } from './constants';
import { recoveryText, riskAlertText, riskAlertTitle } from './alertMessages';
import { risePerMinute } from './waterMetrics';

const RAIN_TIERS = [
  { min: 40, title: 'Intense rainfall detected' },
  { min: 80, title: 'Extreme rainfall detected' },
];
const RISE_ON = 8; // cm per simulated minute
const RISE_OFF = 3;

let counter = 0;
const newId = () => `A-${Date.now().toString(36)}-${(counter += 1)}`;

/**
 * Rule engine. Feed it packets (and connection changes); it returns operations
 * for the UI to apply to the alert list:
 *   { type: 'create', alert } | { type: 'resolve', id, ts } | { type: 'reopen', id, ts }
 *
 * FLOOD RISK (primary, water level only)
 *  - Transition detection: an alert is raised only when the category CHANGES.
 *    Staying in the same category never produces another alert.
 *  - Cooldown: leaving and re-entering a category within the cooldown window re-opens
 *    the previous alert instead of creating a duplicate.
 *  - Recovery: a move to a lower category records a RECOVERY entry and closes
 *    the higher alert; GREEN closes all flood alerts.
 * Rainfall / flow / sensor / network rules are secondary "advisory" alerts.
 */
export class AlertEngine {
  constructor({ cooldownSimSec = ALERT_COOLDOWN_SIM_SEC } = {}) {
    this.cooldownSimSec = cooldownSimSec;
    this.reset();
  }

  reset() {
    this.active = {}; // key -> alert id
    this.riskIndex = 0;
    this.rainTier = -1;
    this.rising = false;
    this.sensorStatus = 'OK';
    this.connection = 'online';
    this.recent = [];
    this.forgetMemory();
    this.suppressed = 0;
  }

  /** Forget cooldown memory (used when the alert list is cleared). */
  forgetMemory() {
    this.lastRiskAlert = {}; // level id -> { id, simT }
    this.lastRecoveryTime = -Infinity;
  }

  _build(key, ts, severity, title, message, ctx, extra = {}) {
    return {
      id: newId(), key, kind: extra.kind || key, ts, severity, title, message,
      details: ctx.details ?? '',
      waterCm: ctx.waterCm ?? null, pct: ctx.pct ?? null, rain: ctx.rain ?? null,
      flow: ctx.flow ?? null, risk: ctx.riskId ?? null,
      acknowledged: false, resolvedAt: null, repeats: 0, ...extra,
    };
  }

  _open(ops, key, ts, severity, title, message, ctx, extra) {
    this._close(ops, key, ts);
    const alert = this._build(key, ts, severity, title, message, ctx, extra);
    this.active[key] = alert.id;
    ops.push({ type: 'create', alert });
    return alert;
  }

  _close(ops, key, ts) {
    if (this.active[key]) {
      ops.push({ type: 'resolve', id: this.active[key], ts });
      delete this.active[key];
    }
  }

  _info(ops, ts, kind, title, message, ctx) {
    ops.push({
      type: 'create',
      alert: this._build('info', ts, 'info', title, message, ctx, { kind, acknowledged: true, resolvedAt: ts }),
    });
  }

  processPacket(p) {
    const ops = [];
    const ts = p.ts;
    const simT = p.simTimeSec;
    const ctx = {
      waterCm: p.water.heightCm, pct: p.water.percentage, rain: p.rain.intensityMmH,
      flow: p.flow.speedMs, riskId: getRiskLevel(p.water.percentage).id,
      details: `Rainfall ${p.rain.intensityMmH.toFixed(1)} mm/h · Flow ${p.flow.speedMs.toFixed(2)} m/s`,
    };
    this.recent.push(p);
    if (this.recent.length > 12) this.recent.shift();

    // ---------- sensor health ----------
    const status = p.water.sensorStatus;
    if (status !== this.sensorStatus) {
      if (status === 'OK') {
        this._close(ops, 'sensor', ts);
        this._info(ops, ts, 'sensor', 'Ultrasonic sensor recovered', 'Readings are valid again.', ctx);
      } else {
        const text = {
          FAULT: ['Ultrasonic sensor fault', 'Fewer than 3 of 5 pings returned a valid echo. ESP32 is holding the last good value.', 'warning'],
          FLATLINE: ['Ultrasonic flat-line suspected', 'Ten identical echo times in a row - the sensor may be stuck. Water level data is unreliable.', 'warning'],
          NOISY: ['Unstable ultrasonic readings', 'High spread between pings. Check the sensor for debris or turbulence.', 'watch'],
        }[status];
        this._open(ops, 'sensor', ts, text[2], text[0], text[1], ctx);
      }
      this.sensorStatus = status;
    }
    const trusted = status === 'OK' || status === 'NOISY';

    // ---------- FLOOD RISK: water level only ----------
    if (trusted) {
      const level = getRiskLevel(p.water.percentage);
      const idx = RISK_LEVELS.indexOf(level);
      if (idx !== this.riskIndex) {
        const from = RISK_LEVELS[this.riskIndex];
        const falling = idx < this.riskIndex;
        this._close(ops, 'risk', ts);

        if (falling) this._recovery(ops, ts, simT, from, level, ctx);

        if (idx > 0) {
          const last = this.lastRiskAlert[level.id];
          if (last && simT - last.simT < this.cooldownSimSec) {
            // cooldown: same category re-entered too quickly -> re-open, no duplicate
            ops.push({ type: 'reopen', id: last.id, ts });
            this.active.risk = last.id;
            this.suppressed += 1;
          } else {
            const alert = this._open(
              ops, 'risk', ts, level.severity, riskAlertTitle(level),
              riskAlertText(level, p.water.percentage, { falling }),
              { ...ctx, details: `${ctx.details} · ${level.systemAction}` },
              { kind: 'risk', levelId: level.id },
            );
            this.lastRiskAlert[level.id] = { id: alert.id, simT };
          }
        }
        this.riskIndex = idx;
      }
    }

    // ---------- advisory: rainfall ----------
    let tier = this.rainTier;
    while (tier < RAIN_TIERS.length - 1 && p.rain.intensityMmH >= RAIN_TIERS[tier + 1].min) tier += 1;
    while (tier >= 0 && p.rain.intensityMmH < RAIN_TIERS[tier].min - 8) tier -= 1;
    if (tier !== this.rainTier) {
      this._close(ops, 'rain', ts);
      if (tier >= 0) {
        this._open(ops, 'rain', ts, 'watch', RAIN_TIERS[tier].title, `Rain gauge reads ${p.rain.intensityMmH.toFixed(1)} mm/h. Additional environmental information; flood risk is based on water level.`, ctx);
      }
      this.rainTier = tier;
    }

    // ---------- advisory: rate of rise ----------
    if (trusted && this.recent.length >= 4) {
      const rate = risePerMinute(this.recent, 5);
      if (!this.rising && rate >= RISE_ON) {
        this.rising = true;
        this._open(ops, 'rise', ts, 'watch', 'Rapid water-level rise', `Level is rising at ${rate.toFixed(1)} cm per minute.`, ctx);
      } else if (this.rising && rate < RISE_OFF) {
        this.rising = false;
        this._close(ops, 'rise', ts);
      }
    }
    return ops;
  }

  _recovery(ops, ts, simT, from, to, ctx) {
    if (simT - this.lastRecoveryTime < this.cooldownSimSec) {
      this.suppressed += 1;
      return;
    }
    this.lastRecoveryTime = simT;
    this._info(ops, ts, 'recovery', `Recovery: ${from.colorName} to ${to.colorName}`, recoveryText(from, to, ctx.pct), ctx);
  }

  processConnection(state, ts, ctx = {}) {
    const ops = [];
    if (state === this.connection) return ops;
    const wasOffline = this.connection === 'offline';
    this.connection = state;
    if (state === 'offline') {
      this._open(ops, 'network', ts, 'warning', 'Telemetry link lost',
        'No data from the ESP32 node. It keeps sampling and queues packets in RAM until the link returns.', ctx);
    } else if (wasOffline) {
      this._close(ops, 'network', ts);
      this._info(ops, ts, 'network', 'Telemetry link restored', 'Queued packets were uploaded.', ctx);
    }
    return ops;
  }
}
