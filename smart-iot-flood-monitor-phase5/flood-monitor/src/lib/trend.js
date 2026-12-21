import { RIVER } from './constants';
import { GAP_MS } from './readings';

export const STABLE_PCT_PER_MIN = 0.3; // below this the level counts as stable

/** Live packets -> trend points. The trend uses the dense packet stream, not the thinned stored readings. */
export const trendPoints = (history) => history.map((p) => ({ t: p.ts, sim: p.simTimeSec, pct: p.water.percentage }));

/**
 * Water-level trend from the newest points: least-squares slope of level
 * against simulated time (the same clock the river physics runs on).
 */
export function computeTrend(readings, { window = 6, stable = STABLE_PCT_PER_MIN } = {}) {
  let pts = readings.slice(-window);
  // only use the newest continuous stretch (a refresh or reset starts a new one)
  for (let i = pts.length - 1; i > 0; i -= 1) {
    if (pts[i].sim < pts[i - 1].sim || pts[i].t - pts[i - 1].t > GAP_MS) {
      pts = pts.slice(i);
      break;
    }
  }
  if (pts.length < 3) return { direction: 'unknown', ratePctPerMin: 0, rateCmPerMin: 0, points: pts.length };

  const xs = pts.map((p) => (p.sim - pts[0].sim) / 60);
  const ys = pts.map((p) => p.pct);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const varX = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  if (varX < 1e-9) return { direction: 'stable', ratePctPerMin: 0, rateCmPerMin: 0, points: pts.length };
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / varX;

  const direction = slope > stable ? 'rising' : slope < -stable ? 'falling' : 'stable';
  return {
    direction,
    ratePctPerMin: slope,
    rateCmPerMin: (slope * RIVER.maxCapacityCm) / 100,
    points: pts.length,
  };
}

/** Rate of change (cm per simulated minute) for every reading, over a 3-reading window. */
export function riseSeries(rows) {
  return rows.map((r, i) => {
    const prev = rows[i - 3];
    if (!prev || r.sim <= prev.sim || r.t - prev.t > GAP_MS) return null;
    return (r.cm - prev.cm) / ((r.sim - prev.sim) / 60);
  });
}
