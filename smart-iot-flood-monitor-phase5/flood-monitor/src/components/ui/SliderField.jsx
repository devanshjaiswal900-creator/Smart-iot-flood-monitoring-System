/** Labelled slider with a numeric input. `track` is an optional CSS gradient. */
export default function SliderField({ label, value, min, max, step = 1, unit, onChange, track, hint, disabled = false }) {
  const clampNum = (v) => Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="label">{label}</span>
        <span className="flex items-center gap-1.5">
          <input
            type="number" min={min} max={max} step={step} value={Number(value.toFixed(2))} disabled={disabled}
            onChange={(e) => onChange(clampNum(parseFloat(e.target.value)))}
            className="input mono !w-24 !px-2 !py-1 text-right text-sm"
            aria-label={`${label} value`}
          />
          <span className="w-12 text-xs text-slate-500">{unit}</span>
        </span>
      </div>
      <div className="relative">
        <div
          className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full"
          style={{ background: track || 'linear-gradient(90deg,#33497a,#33497a)' }}
        />
        <input
          type="range" className="range-clean" min={min} max={max} step={step} value={value} disabled={disabled}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          aria-label={label}
        />
      </div>
      {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
    </div>
  );
}
