export const APP = {
  title: 'SMART IoT FLOOD MONITORING SYSTEM',
  subtitle: 'IoT-Based Real-Time Flood Detection & Early Warning System',
  version: '1.1.0',
};

/** River / station geometry. Everything is expressed in centimetres. */
export const RIVER = {
  stationName: 'Riverside Station RS-01',
  maxCapacityCm: 500, // water level range: 0 - 500 cm
  sensorMountHeightCm: 550, // ultrasonic sensor height above the river bed
  channelWidthM: 25, // used for the (estimated) discharge
};

/**
 * FLOOD DETECTION THRESHOLDS (percentage of river capacity).
 *   GREEN  - NORMAL   : level <  50
 *   YELLOW - WARNING  : 50 <= level <= 75   (75 itself is still YELLOW)
 *   RED    - CRITICAL : level >  75
 * The water level is the only value used for classification.
 */
export const THRESHOLDS = { warningFrom: 50, criticalAbove: 75 };

/** Simulated monitoring frequency: seconds between ESP32 samples per risk level. */
export const MONITORING_INTERVAL_SEC = { normal: 4, warning: 2, critical: 1 };

/**
 * Do not re-notify the same category if it is re-entered within this window.
 * Measured in SIMULATED seconds so it behaves identically at 1x-10x speed:
 * 450 simulated seconds = 15 real seconds at 1x.
 */
export const ALERT_COOLDOWN_SIM_SEC = 450;

export const RISK_LEVELS = [
  {
    id: 'normal', label: 'Normal', colorName: 'GREEN', min: 0, hex: '#22c55e', severity: 'info',
    range: 'Below 50%',
    summary: 'River is within safe limits. Normal monitoring.',
    systemAction: 'Standard monitoring (low sampling rate)',
    distribution: 'Web dashboard update only',
  },
  {
    id: 'warning', label: 'Warning', colorName: 'YELLOW', min: THRESHOLDS.warningFrom, hex: '#eab308', severity: 'warning',
    range: '50% to 75% (inclusive)',
    summary: 'Water is high. Stay alert and monitor the situation.',
    systemAction: 'Increased monitoring frequency',
    distribution: 'Warning alert, SMS to Disaster Management Team (simulated)',
  },
  {
    id: 'critical', label: 'Critical', colorName: 'RED', min: THRESHOLDS.criticalAbove, hex: '#ef4444', severity: 'critical',
    range: 'Above 75%',
    summary: 'Flooding likely or in progress. Emergency precautions advised.',
    systemAction: 'Continuous live streaming (highest sampling rate)',
    distribution: 'Public sirens, mass SMS, app push alerts (simulated)',
  },
];

/** The one place where a water-level percentage becomes a risk category. */
export function getRiskLevel(percentage = 0) {
  if (percentage > THRESHOLDS.criticalAbove) return RISK_LEVELS[2];
  if (percentage >= THRESHOLDS.warningFrom) return RISK_LEVELS[1];
  return RISK_LEVELS[0];
}

export const SEVERITY = {
  info: { label: 'Info', hex: '#38bdf8', rank: 0 },
  watch: { label: 'Advisory', hex: '#a78bfa', rank: 1 },
  warning: { label: 'Warning', hex: '#eab308', rank: 2 },
  critical: { label: 'Critical', hex: '#ef4444', rank: 3 },
};

export const SIM = {
  tickMs: 1000, // physics tick; ESP32 samples every N ticks depending on risk level
  simSecondsPerTick: 30, // each tick represents 30 s of simulated river time (x speed)
  historyLimit: 3600,
  speeds: [1, 2, 5, 10],
};
