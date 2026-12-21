import { RISK_LEVELS } from '../../lib/constants';

/** All / GREEN / YELLOW / RED filter buttons. */
export default function RiskFilter({ value, onChange }) {
  const opts = [{ id: 'all', label: 'All', hex: '#38bdf8' }, ...RISK_LEVELS.map((l) => ({ id: l.id, label: l.colorName, hex: l.hex }))];
  return (
    <div className="inline-flex rounded-lg border border-white/10 bg-navy-900/70 p-0.5" role="group" aria-label="Filter by risk">
      {opts.map((o) => {
        const active = value === o.id;
        return (
          <button key={o.id} type="button" onClick={() => onChange(o.id)} aria-pressed={active}
            className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold tracking-wider transition"
            style={active ? { background: `${o.hex}26`, color: o.hex } : { color: '#94a3b8' }}>
            {o.id !== 'all' && <span className="h-2 w-2 rounded-full" style={{ background: o.hex }} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
