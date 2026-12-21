export default function StatusPill({ color, children, className = '', pulse = false }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${pulse ? 'animate-siren' : ''} ${className}`}
      style={{ color, borderColor: `${color}55`, background: `${color}1a` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}
