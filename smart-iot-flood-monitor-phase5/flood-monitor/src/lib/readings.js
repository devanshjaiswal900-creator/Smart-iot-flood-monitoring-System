import { getRiskLevel, RISK_LEVELS } from './constants';
import { fmtTime } from './format';

export const READINGS_LIMIT = 5000;
export const GAP_MS = 90000; // a longer silence breaks chart lines
const DURATION_CAP_MS = 60000;
const RISK_IDS = RISK_LEVELS.map((l) => l.id);

/** Compact record stored for history, analytics and the historical table. */
export function toReading(p, status = {}) {
  return {
    id: `${p.ts}-${p.seq}`,
    t: p.ts,
    sim: p.simTimeSec,
    pct: p.water.percentage,
    cm: p.water.heightCm,
    rain: p.rain.intensityMmH,
    flow: p.flow.speedMs,
    risk: getRiskLevel(p.water.percentage).id,
    mode: status.mode ?? 'scenario',
    scn: status.scn ?? '',
  };
}

/**
 * Duplicate guard: a reading is stored once. Every distinct sample from the
 * ESP32 is kept, so charts and tables advance with every update.
 */
export function shouldStore(prev, next, { intervalMs = 0 } = {}) {
  if (!prev) return true;
  if (next.id === prev.id) return false;
  if (!intervalMs) return true; // local mode: keep every reading
  // cloud mode: one reading per storage interval, plus every change of risk or simulation status
  return next.t - prev.t >= intervalMs || next.risk !== prev.risk || next.mode !== prev.mode || next.scn !== prev.scn;
}

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Cleans data read from storage. Returns null when it is mostly unusable. */
export function validateReadings(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  const out = [];
  for (const r of raw) {
    if (!r || typeof r.id !== 'string' || seen.has(r.id)) continue;
    if (![r.t, r.sim, r.pct, r.cm, r.rain, r.flow].every(finite) || !RISK_IDS.includes(r.risk)) continue;
    seen.add(r.id);
    out.push({ id: r.id, t: r.t, sim: r.sim, pct: r.pct, cm: r.cm, rain: r.rain, flow: r.flow, risk: r.risk, mode: typeof r.mode === 'string' ? r.mode : 'scenario', scn: typeof r.scn === 'string' ? r.scn : '' });
  }
  if (raw.length > 0 && out.length < raw.length / 2) return null;
  out.sort((a, b) => a.t - b.t);
  return out.length > READINGS_LIMIT ? out.slice(out.length - READINGS_LIMIT) : out;
}

/** Readings of the last `minutes` minutes (0 = everything), oldest first. */
export function selectWindow(readings, nowMs, minutes) {
  if (!minutes) return readings;
  const cutoff = nowMs - minutes * 60000;
  let i = readings.length;
  while (i > 0 && readings[i - 1].t >= cutoff) i -= 1;
  return readings.slice(i);
}

/** Even sampling that always keeps the newest reading. */
export function downsample(rows, maxPoints) {
  if (rows.length <= maxPoints) return rows;
  const stride = Math.ceil(rows.length / maxPoints);
  const out = rows.filter((_, i) => i % stride === 0);
  if (out[out.length - 1] !== rows[rows.length - 1]) out.push(rows[rows.length - 1]);
  return out;
}

export const rowFromReading = (r) => ({ t: r.t, time: fmtTime(r.t), level: r.cm, cm: r.cm, pct: r.pct, rain: r.rain, flow: r.flow, risk: r.risk, sim: r.sim });

/** Inserts an empty row after long silences so charts show a break, not a false line. */
export function withGaps(rows, gapMs = GAP_MS) {
  const out = [];
  rows.forEach((row, i) => {
    const prev = rows[i - 1];
    if (prev && row.t - prev.t > gapMs) {
      out.push({ t: prev.t + 1, time: fmtTime(prev.t + 1), level: null, cm: null, pct: null, rain: null, flow: null, rise: null, risk: null });
    }
    out.push(row);
  });
  return out;
}

/** Duration (ms) each reading "was valid for": until the next one, capped. */
export function durations(rows, endMs) {
  return rows.map((r, i) => {
    const next = rows[i + 1];
    const d = (next ? next.t : endMs) - r.t;
    return Math.max(0, Math.min(d, DURATION_CAP_MS));
  });
}

/** Share of time spent in each risk category. */
export function riskDistribution(rows, endMs) {
  const ms = { normal: 0, warning: 0, critical: 0 };
  const counts = { normal: 0, warning: 0, critical: 0 };
  const d = durations(rows, endMs);
  rows.forEach((r, i) => {
    ms[r.risk] += d[i];
    counts[r.risk] += 1;
  });
  const total = ms.normal + ms.warning + ms.critical;
  return { ms, counts, total };
}

export function timeWeightedAverage(rows, key, endMs) {
  const d = durations(rows, endMs);
  const total = d.reduce((a, b) => a + b, 0);
  if (!total) return rows.length ? rows.reduce((a, r) => a + r[key], 0) / rows.length : 0;
  return rows.reduce((a, r, i) => a + r[key] * d[i], 0) / total;
}

/** Rows for the historical-data table: risk filter, time window and sort order. */
export function queryReadings(readings, { risk = 'all', minutes = 0, nowMs = Date.now(), sort = 'newest' } = {}) {
  let rows = selectWindow(readings, nowMs, minutes);
  if (risk !== 'all') rows = rows.filter((r) => r.risk === risk);
  return sort === 'newest' ? [...rows].reverse() : rows;
}

export function paginate(rows, page, size) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(Math.max(1, page), pages);
  return { page: p, pages, total: rows.length, items: rows.slice((p - 1) * size, p * size) };
}

/** Fixed time axis for a "last N minutes" chart. */
export function makeTimeAxis(nowMs, minutes, tickCount = 6) {
  const start = nowMs - minutes * 60000;
  const step = (nowMs - start) / (tickCount - 1);
  return { start, end: nowMs, ticks: Array.from({ length: tickCount }, (_, i) => Math.round(start + i * step)) };
}
