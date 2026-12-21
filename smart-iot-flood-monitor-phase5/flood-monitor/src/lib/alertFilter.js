import { alertRisk, alertStatus } from './alertView';

/** Search + risk filter + status filter + sort for the alert history. */
export function filterAlerts(alerts, { risk = 'all', status = 'all', query = '', sort = 'newest' } = {}) {
  const q = query.trim().toLowerCase();
  const out = alerts.filter((a) => {
    const r = alertRisk(a);
    if (risk !== 'all' && r?.id !== risk) return false;
    const st = alertStatus(a);
    if (status !== 'all' && st.id !== status) return false;
    if (q) {
      const hay = `${a.id} ${a.title} ${a.message} ${a.details || ''} ${r?.colorName || ''} ${r?.label || ''} ${st.label}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return out.sort((a, b) => (sort === 'oldest' ? a.ts - b.ts : b.ts - a.ts));
}
