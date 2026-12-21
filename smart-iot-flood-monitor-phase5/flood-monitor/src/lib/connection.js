/** Link status shown in the UI. Derived from controls and the age of the newest packet. */
export function computeConnection(controls, latest, now) {
  if (controls.paused) return 'paused';
  if (controls.networkState === 'offline') return 'offline';
  if (latest && now - latest.ts > 20000) return 'offline';
  if (controls.networkState === 'degraded') return 'degraded';
  return 'online';
}
