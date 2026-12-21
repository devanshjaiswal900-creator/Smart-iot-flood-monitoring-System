/** Rainfall intensity classes (mm/h), based on common meteorological bands. */
export function rainClass(mmH) {
  if (mmH < 0.5) return { label: 'Dry', color: '#94a3b8' };
  if (mmH < 2.5) return { label: 'Light', color: '#22c55e' };
  if (mmH < 7.6) return { label: 'Moderate', color: '#38bdf8' };
  if (mmH < 50) return { label: 'Heavy', color: '#eab308' };
  return { label: 'Violent', color: '#ef4444' };
}

export const batteryPercent = (v) => Math.round(Math.min(100, Math.max(0, ((v - 3.6) / (4.2 - 3.6)) * 100)));
