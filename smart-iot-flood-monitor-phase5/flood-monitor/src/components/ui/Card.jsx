export default function Card({ title, subtitle, icon: Icon, action, className = '', bodyClass = 'card-pad', children }) {
  return (
    <section className={`card animate-fade-up ${className}`}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5 sm:pt-5">
          <div className="flex min-w-0 items-center gap-3">
            {Icon && (
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-navy-700/60 text-sky-300">
                <Icon size={18} />
              </span>
            )}
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold tracking-wide text-slate-100">{title}</h3>
              {subtitle && <p className="truncate text-xs text-slate-400">{subtitle}</p>}
            </div>
          </div>
          {action}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}
