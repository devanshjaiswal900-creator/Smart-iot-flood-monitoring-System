/**
 * Automatic flood event: calm weather -> rain builds -> heavy rainfall ->
 * flood peak -> rain stops -> recovery. Stages only change the rain target and
 * drainage; the river physics (environment.js) produces the smooth rise and
 * fall of level and flow, so nothing jumps randomly.
 * `steps` are physics steps (30 simulated seconds each), so the event looks
 * the same at any simulation speed.
 */
export const AUTO_STAGES = [
  { id: 'calm', label: 'Calm weather', targetRain: 1.5, drainBoost: 1, steps: 8, description: 'Dry conditions, river at base level.' },
  { id: 'light', label: 'Rain begins', targetRain: 18, drainBoost: 1, steps: 25, description: 'Light to moderate rain starts upstream.' },
  { id: 'steady', label: 'Steady rain', targetRain: 38, drainBoost: 1, steps: 60, description: 'Prolonged rain, river climbs steadily.' },
  { id: 'heavy', label: 'Heavy rainfall', targetRain: 70, drainBoost: 1, steps: 60, description: 'Torrential rain, flood develops.' },
  { id: 'peak', label: 'Flood peak', targetRain: 100, drainBoost: 1, steps: 45, description: 'Extreme rainfall, river at or above capacity.' },
  { id: 'recede', label: 'Rain stops - recovery', targetRain: 0, drainBoost: 1.7, steps: 150, description: 'Catchment drains, water level recovers.' },
  { id: 'recovered', label: 'Normal again', targetRain: 1.5, drainBoost: 1, steps: 15, description: 'River back inside safe limits.' },
];
