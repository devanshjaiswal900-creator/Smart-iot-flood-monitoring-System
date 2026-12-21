/** Labels and colours for the Firebase connection indicator. */
export function cloudMeta(cloud) {
  if (cloud.mode === 'local' || !cloud.configured) {
    return { key: 'local', label: 'Local mode', short: 'Local', color: '#94a3b8', pulse: false };
  }
  switch (cloud.state) {
    case 'connected': return { key: 'connected', label: 'Connected', short: 'Connected', color: '#22c55e', pulse: false };
    case 'connecting': return { key: 'connecting', label: 'Connecting', short: 'Connecting', color: '#38bdf8', pulse: true };
    case 'offline': return { key: 'offline', label: 'Offline', short: 'Offline', color: '#eab308', pulse: false };
    case 'error': return { key: 'error', label: 'Error', short: 'Error', color: '#ef4444', pulse: false };
    default: return { key: 'signedout', label: 'Not signed in', short: 'Signed out', color: '#94a3b8', pulse: false };
  }
}
