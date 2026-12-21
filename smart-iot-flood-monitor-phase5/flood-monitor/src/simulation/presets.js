/**
 * Quick simulation scenarios. Selecting one applies these readings
 * immediately to the virtual river and holds them until changed.
 * `expected` is the classification the detection algorithm must produce.
 */
export const PRESETS = {
  normal: {
    id: 'normal', label: 'Normal Condition', levelPct: 30, rainMmH: 5, flowMs: 1.2, expected: 'GREEN',
    description: 'Calm river, light drizzle, normal flow.',
  },
  warning: {
    id: 'warning', label: 'Warning Condition', levelPct: 65, rainMmH: 40, flowMs: 2.8, expected: 'YELLOW',
    description: 'Rising river, heavy rain, increased flow.',
  },
  critical: {
    id: 'critical', label: 'Critical Flood Condition', levelPct: 85, rainMmH: 100, flowMs: 4.5, expected: 'RED',
    description: 'Flooding conditions, extreme rain, very fast flow.',
  },
};
