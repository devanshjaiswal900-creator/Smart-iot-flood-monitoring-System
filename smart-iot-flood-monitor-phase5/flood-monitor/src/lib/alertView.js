import { RISK_LEVELS, SEVERITY, getRiskLevel } from './constants';

/** Risk category of an alert (older stored alerts fall back to their water level). */
export function alertRisk(a) {
  const byId = RISK_LEVELS.find((l) => l.id === a.risk);
  if (byId) return byId;
  return typeof a.pct === 'number' ? getRiskLevel(a.pct) : null;
}

/** Display status: Active / Acknowledged / Resolved (or Info / Recovered). */
export function alertStatus(a) {
  if (a.severity === 'info') {
    return a.kind === 'recovery'
      ? { id: 'info', label: 'Recovered', color: '#22c55e' }
      : { id: 'info', label: 'Info', color: '#38bdf8' };
  }
  if (a.resolvedAt) return { id: 'resolved', label: 'Resolved', color: '#94a3b8' };
  if (a.acknowledged) return { id: 'acknowledged', label: 'Acknowledged', color: '#38bdf8' };
  return { id: 'active', label: 'Active', color: SEVERITY[a.severity]?.hex ?? '#f97316' };
}

export const displayId = (id) => String(id).toUpperCase();
