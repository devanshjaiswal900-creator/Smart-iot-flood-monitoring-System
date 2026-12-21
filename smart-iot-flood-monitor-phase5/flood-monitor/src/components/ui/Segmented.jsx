export default function Segmented({ options, value, onChange, size = 'md' }) {
  const pad = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm';
  return (
    <div className="inline-flex rounded-lg border border-white/10 bg-navy-900/70 p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            onClick={() => onChange(o.value)}
            className={`rounded-md font-medium transition ${pad} ${active ? 'bg-sky-500/25 text-sky-100 shadow-inner' : 'text-slate-400 hover:text-slate-200'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
