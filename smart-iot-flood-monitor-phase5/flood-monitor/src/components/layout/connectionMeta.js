export const CONNECTION_META = {
  online: { label: 'Connected', color: '#22c55e', detail: 'ESP32 node streaming' },
  degraded: { label: 'Weak Signal', color: '#eab308', detail: 'Packet loss, retrying' },
  offline: { label: 'Disconnected', color: '#ef4444', detail: 'Queueing data on node' },
  paused: { label: 'Sim Paused', color: '#38bdf8', detail: 'Simulation paused' },
};
