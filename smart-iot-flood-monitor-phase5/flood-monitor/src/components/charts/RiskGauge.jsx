import { RISK_LEVELS } from '../../lib/constants';

const CX = 120;
const CY = 118;
const R = 88;
const polar = (pct, r = R) => {
  const deg = 180 - pct * 1.8;
  const rad = (deg * Math.PI) / 180;
  return [CX + r * Math.cos(rad), CY - r * Math.sin(rad)];
};
const arc = (a, b) => {
  const [x1, y1] = polar(a);
  const [x2, y2] = polar(b);
  return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`;
};

/** Semi-circular flood-risk gauge with an animated needle. */
export default function RiskGauge({ pct, risk }) {
  const bounds = [...RISK_LEVELS.map((l) => l.min), 100];
  const angle = -90 + Math.min(100, Math.max(0, pct)) * 1.8;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 240 140" className="w-full max-w-[300px]">
        <path d={arc(0, 100)} stroke="#ffffff0f" strokeWidth={22} fill="none" strokeLinecap="butt" />
        {RISK_LEVELS.map((l, i) => (
          <path key={l.id} d={arc(bounds[i] + 0.4, bounds[i + 1] - 0.4)} stroke={l.hex} strokeWidth={18} fill="none"
            opacity={risk.id === l.id ? 1 : 0.28} style={{ transition: 'opacity .5s' }} />
        ))}
        {[0, 50, 75, 100].map((v) => {
          const [x, y] = polar(v, R + 20);
          return <text key={v} x={x} y={y + 3} textAnchor="middle" fontSize="9" fill="#64748b">{v}</text>;
        })}
        <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: `${CX}px ${CY}px`, transition: 'transform .9s cubic-bezier(.3,1.4,.5,1)' }}>
          <polygon points={`${CX - 4},${CY} ${CX + 4},${CY} ${CX},${CY - 74}`} fill="#e2e8f0" />
        </g>
        <circle cx={CX} cy={CY} r={9} fill="#0a1122" stroke={risk.hex} strokeWidth={3} />
      </svg>
      <div className="-mt-1 text-center">
        <div className="mono text-4xl font-extrabold text-white">{pct.toFixed(1)}<span className="text-xl text-slate-400">%</span></div>
        <div className="mt-1 text-sm font-bold uppercase tracking-[0.2em]" style={{ color: risk.hex }}>{risk.colorName} / {risk.label}</div>
        <p className="mt-1 text-xs text-slate-400">{risk.summary}</p>
      </div>
    </div>
  );
}
