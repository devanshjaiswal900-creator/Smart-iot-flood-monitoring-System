import { RIVER, RISK_LEVELS, THRESHOLDS } from '../../lib/constants';

const BED = 340;
const TOP = 40; // sensor face (550 cm above the bed)
const S = (BED - TOP) / RIVER.sensorMountHeightCm; // px per cm
const X1 = 70;
const X2 = 190;

const wavePath = (() => {
  let d = 'M30 0 Q 40 -5 50 0';
  for (let x = 70; x <= 270; x += 20) d += ` T ${x} 0`;
  return `${d} L 270 420 L 30 420 Z`;
})();

/**
 * Cross-section of the river with the ultrasonic sensor above it.
 * The cone, water surface and labels all follow the live reading.
 */
export default function RiverGauge({ heightCm, distanceCm, risk, className = '' }) {
  const surfaceY = BED - heightCm * S;
  const y = (cm) => BED - cm * S;
  const gap = surfaceY - TOP;
  const marks = [
    { cm: (THRESHOLDS.warningFrom / 100) * RIVER.maxCapacityCm, l: RISK_LEVELS[1] },
    { cm: (THRESHOLDS.criticalAbove / 100) * RIVER.maxCapacityCm, l: RISK_LEVELS[2] },
  ];
  return (
    <svg viewBox="0 0 280 380" className={className} role="img" aria-label="River water level gauge">
      <defs>
        <linearGradient id="rg-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={risk.hex} stopOpacity="0.9" />
          <stop offset="100%" stopColor={risk.hex} stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id="rg-cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.05" />
        </linearGradient>
        <clipPath id="rg-channel"><rect x={X1} y={TOP} width={X2 - X1} height={BED - TOP} /></clipPath>
      </defs>

      {/* ground and channel */}
      <rect x="0" y="300" width={X1} height="70" fill="#1b2438" />
      <rect x={X2} y="300" width={280 - X2} height="70" fill="#1b2438" />
      <rect x={X1} y={BED} width={X2 - X1} height="30" fill="#2a2f3a" />
      <rect x={X1} y={TOP} width={X2 - X1} height={BED - TOP} fill="#0b1326" />

      {/* ultrasonic cone */}
      <polygon points={`122,${TOP} 138,${TOP} ${X2 - 8},${BED} ${X1 + 8},${BED}`} fill="url(#rg-cone)" />
      <line x1="130" y1={TOP} x2="130" y2={surfaceY} stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="4 4" className="animate-flow" />

      {/* water */}
      <g clipPath="url(#rg-channel)">
        <g style={{ transform: `translateY(${surfaceY}px)`, transition: 'transform .8s ease' }}>
          <g className="animate-wave"><path d={wavePath} fill="url(#rg-water)" /></g>
          <g className="animate-wave-slow" opacity="0.5"><path d={wavePath} fill={risk.hex} transform="translate(0,5)" opacity="0.35" /></g>
        </g>
      </g>

      {/* scale */}
      {[0, 100, 200, 300, 400, 500].map((cm) => (
        <g key={cm}>
          <line x1={X1 - 6} x2={X1} y1={y(cm)} y2={y(cm)} stroke="#64748b" />
          <text x={X1 - 10} y={y(cm) + 3} textAnchor="end" fontSize="10" fill="#94a3b8" className="mono">{cm}</text>
        </g>
      ))}
      <text x="8" y="22" fontSize="10" fill="#64748b">cm above bed</text>

      {/* thresholds */}
      {marks.map(({ cm, l }) => (
        <g key={cm}>
          <line x1={X1} x2={X2 + 6} y1={y(cm)} y2={y(cm)} stroke={l.hex} strokeDasharray="4 3" opacity="0.9" />
          <text x={X2 + 10} y={y(cm) + 3} fontSize="9" fontWeight="700" fill={l.hex}>{l.colorName}</text>
        </g>
      ))}
      <line x1={X1} x2={X2 + 6} y1={y(500)} y2={y(500)} stroke="#e2e8f0" strokeDasharray="2 3" opacity="0.6" />
      <text x={X2 + 10} y={y(500) + 3} fontSize="9" fill="#e2e8f0">MAX</text>

      {/* sensor body */}
      <rect x="112" y="14" width="36" height={TOP - 14} rx="5" fill="#223660" stroke="#38bdf8" strokeWidth="1.5" />
      <circle cx="122" cy={TOP - 8} r="4" fill="#0a1122" stroke="#38bdf8" />
      <circle cx="138" cy={TOP - 8} r="4" fill="#0a1122" stroke="#38bdf8" />
      <text x="130" y="11" textAnchor="middle" fontSize="8" fill="#94a3b8">ULTRASONIC</text>

      {/* live readouts */}
      {gap > 34 && (
        <text x="136" y={(TOP + surfaceY) / 2 + 4} fontSize="11" fill="#7dd3fc" className="mono" fontWeight="600">
          d = {distanceCm.toFixed(1)} cm
        </text>
      )}
      <text x="130" y={Math.min(surfaceY + 22, BED - 8)} textAnchor="middle" fontSize="12" fill="#fff" className="mono" fontWeight="700"
        style={{ transition: 'all .8s ease' }}>
        h = {heightCm.toFixed(1)} cm
      </text>
    </svg>
  );
}
