/** Formats 65 -> "65%", 65.2 -> "65.2%". */
export const fmtPct = (p) => `${Number(Number(p).toFixed(1))}%`;

/** Alert text for entering a risk category. */
export function riskAlertText(level, pct, { falling = false } = {}) {
  switch (level.id) {
    case 'critical':
      return `CRITICAL FLOOD WARNING! River water level has reached ${fmtPct(pct)}. Immediate precautions are advised for vulnerable areas.`;
    case 'warning':
      return falling
        ? `FLOOD WARNING: River water level has fallen to ${fmtPct(pct)} but remains in the warning range. Please remain alert and monitor the situation.`
        : `FLOOD WARNING: River water level has reached ${fmtPct(pct)}. Please remain alert and monitor the situation.`;
    default:
      return `River water level is ${fmtPct(pct)}. Conditions are normal.`;
  }
}

export const riskAlertTitle = (level) => `${level.colorName} - ${level.label.toUpperCase()}`;

export function recoveryText(from, to, pct) {
  return `RECOVERY: River water level has fallen to ${fmtPct(pct)}. Status improved from ${from.colorName} (${from.label}) to ${to.colorName} (${to.label}).`;
}
