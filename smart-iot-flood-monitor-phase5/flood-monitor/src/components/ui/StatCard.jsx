export default function StatCard({ label, value, unit, icon: Icon, color = '#38bdf8', sub, children, delay = 0 }) {
  return (
    <div
      className="card card-pad relative overflow-hidden animate-fade-up"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="absolute inset-x-0 top-0 h-[2px]" style={{ background: `linear-gradient(90deg, ${color}, transparent)` }} />
      <div className="flex items-start justify-between">
        <span className="label">{label}</span>
        {Icon && (
          <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ background: `${color}22`, color }}>
            <Icon size={17} />
          </span>
        )}
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="mono text-3xl font-bold leading-none text-white">{value}</span>
        {unit && <span className="text-sm font-medium text-slate-400">{unit}</span>}
      </div>
      {sub && <div className="mt-2 text-xs text-slate-400">{sub}</div>}
      {children}
    </div>
  );
}
