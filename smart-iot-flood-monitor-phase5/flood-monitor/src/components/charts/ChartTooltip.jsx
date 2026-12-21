import { fmtTime } from '../../lib/format';

export default function ChartTooltip({ active, payload, label, items, extra }) {
  if (!active || !payload?.length) return null;
  const shown = payload.filter((p) => p.value != null);
  if (!shown.length) return null;
  const extras = extra ? extra(payload[0].payload) : [];
  return (
    <div className="rounded-lg border border-white/10 bg-navy-900/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <div className="mono mb-1 text-slate-400">{typeof label === 'number' ? fmtTime(label) : label}</div>
      {[...shown.map((p) => {
        const meta = items?.[p.dataKey] ?? { name: p.name, unit: '' };
        return { key: p.dataKey, color: p.color || p.stroke || p.fill, name: meta.name, unit: meta.unit, digits: meta.digits ?? 1, value: p.value };
      }), ...extras.map((e) => ({ key: e.name, color: '#64748b', digits: 1, ...e }))].map((row) => (
        <div key={row.key} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: row.color }} />
          <span className="text-slate-300">{row.name}</span>
          <span className="mono ml-auto pl-3 font-semibold text-white">
            {typeof row.value === 'number' ? row.value.toFixed(row.digits) : row.value}
            {row.unit && <span className="ml-0.5 text-slate-400">{row.unit}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}
