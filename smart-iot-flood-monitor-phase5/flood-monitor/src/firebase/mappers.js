import { RISK_LEVELS } from '../lib/constants';

/**
 * Firestore document shapes.
 *
 *  sensor_readings/{id}   one document per STORED reading (storage interval, see Cloud page)
 *  alerts/{id}            one document per alert (updated when acknowledged / resolved)
 *  notifications/{id}     one document per in-app notification (updated when read)
 *  system_settings/app    storage interval, retention, station id
 *
 * `t` fields are Firestore Timestamps. Readings carry `expireAt` so a Firestore TTL policy
 * can delete old data automatically (keeps storage cost bounded).
 */
const DAY_MS = 86400000;
const riskName = (id) => RISK_LEVELS.find((l) => l.id === id)?.colorName ?? 'GREEN';

export function readingToDoc(r, { Timestamp, stationId, retentionDays }) {
  return {
    t: Timestamp.fromMillis(r.t),
    waterLevelPct: r.pct,
    waterLevelCm: r.cm,
    rainfallMmH: r.rain,
    flowMs: r.flow,
    risk: r.risk,
    riskLabel: riskName(r.risk),
    simTimeSec: r.sim,
    simulation: { status: r.mode ?? 'scenario', detail: r.scn ?? '' },
    stationId,
    expireAt: Timestamp.fromMillis(r.t + retentionDays * DAY_MS),
    v: 2,
  };
}

export function readingFromDoc(id, d) {
  return {
    id,
    t: d.t?.toMillis ? d.t.toMillis() : Number(d.t),
    sim: Number(d.simTimeSec ?? 0),
    pct: Number(d.waterLevelPct),
    cm: Number(d.waterLevelCm),
    rain: Number(d.rainfallMmH),
    flow: Number(d.flowMs),
    risk: d.risk,
    mode: d.simulation?.status ?? 'scenario',
    scn: d.simulation?.detail ?? '',
  };
}

const ms = (ts) => (ts?.toMillis ? ts.toMillis() : ts ?? null);

export function alertToDoc(a, { Timestamp, stationId }) {
  return {
    t: Timestamp.fromMillis(a.ts),
    type: a.kind || a.key || 'alert',
    key: a.key ?? '',
    risk: a.risk ?? null,
    severity: a.severity,
    title: a.title,
    message: a.message,
    details: a.details ?? '',
    waterLevelPct: a.pct ?? null,
    waterLevelCm: a.waterCm ?? null,
    rainfallMmH: a.rain ?? null,
    flowMs: a.flow ?? null,
    acknowledged: !!a.acknowledged,
    resolvedAt: a.resolvedAt ? Timestamp.fromMillis(a.resolvedAt) : null,
    resolvedNote: a.resolvedNote ?? '',
    repeats: a.repeats ?? 0,
    sessionId: a.sid ?? '',
    updatedMs: a._u ?? Date.now(),
    stationId,
    v: 2,
  };
}

export function alertFromDoc(id, d) {
  return {
    id,
    ts: ms(d.t),
    kind: d.type,
    key: d.key || d.type,
    risk: d.risk ?? null,
    severity: d.severity,
    title: d.title ?? '',
    message: d.message ?? '',
    details: d.details ?? '',
    pct: d.waterLevelPct ?? null,
    waterCm: d.waterLevelCm ?? null,
    rain: d.rainfallMmH ?? null,
    flow: d.flowMs ?? null,
    acknowledged: !!d.acknowledged,
    resolvedAt: ms(d.resolvedAt),
    resolvedNote: d.resolvedNote || undefined,
    repeats: d.repeats ?? 0,
    sid: d.sessionId ?? '',
    _u: d.updatedMs ?? 0,
  };
}

export function notificationToDoc(n, { Timestamp, stationId }) {
  return {
    alertId: n.alertId,
    t: Timestamp.fromMillis(n.ts),
    title: n.title,
    message: n.message,
    details: n.details ?? '',
    risk: n.risk ?? null,
    severity: n.severity,
    kind: n.kind ?? '',
    read: !!n.read,
    repeats: n.repeats ?? 0,
    waterLevelPct: n.pct ?? null,
    waterLevelCm: n.waterCm ?? null,
    rainfallMmH: n.rain ?? null,
    flowMs: n.flow ?? null,
    updatedMs: n._u ?? Date.now(),
    stationId,
    v: 2,
  };
}

export function notificationFromDoc(id, d) {
  return {
    id,
    alertId: d.alertId,
    ts: ms(d.t),
    title: d.title ?? '',
    message: d.message ?? '',
    details: d.details ?? '',
    risk: d.risk ?? null,
    severity: d.severity,
    kind: d.kind ?? '',
    read: !!d.read,
    repeats: d.repeats ?? 0,
    pct: d.waterLevelPct ?? null,
    waterCm: d.waterLevelCm ?? null,
    rain: d.rainfallMmH ?? null,
    flow: d.flowMs ?? null,
    _u: d.updatedMs ?? 0,
  };
}
