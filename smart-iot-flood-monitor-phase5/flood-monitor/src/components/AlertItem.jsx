import { AlertTriangle, BellRing, Check, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { SEVERITY } from '../lib/constants';
import { fmtTime } from '../lib/format';

const ICONS = { info: Info, watch: BellRing, warning: AlertTriangle, critical: ShieldAlert };

export default function AlertItem({ alert, onAck }) {
  const sev = SEVERITY[alert.severity];
  const recovery = alert.kind === 'recovery';
  const Icon = recovery ? CheckCircle2 : ICONS[alert.severity];
  const color = recovery ? '#22c55e' : sev.hex;
  const active = !alert.resolvedAt && alert.severity !== 'info';
  return (
    <div className="flex gap-3 rounded-xl border border-white/[0.06] bg-navy-900/50 p-3 transition hover:border-white/15"
      style={active ? { borderLeft: `3px solid ${color}` } : undefined}>
      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ background: `${color}22`, color: color }}>
        <Icon size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold text-slate-100">{alert.title}</span>
          {active ? (
            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase" style={{ background: `${color}22`, color: color }}>Active</span>
          ) : alert.severity !== 'info' ? (
            <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-400">Resolved</span>
          ) : null}
          <span className="mono ml-auto text-[11px] text-slate-500">{fmtTime(alert.ts)}</span>
        </div>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{alert.message}</p>
        {alert.details && <p className="mono mt-0.5 text-[11px] text-slate-500">{alert.details}</p>}
        {alert.repeats > 0 && <p className="mt-0.5 text-[11px] text-slate-500">Re-entered {alert.repeats}× within cooldown (no duplicate created)</p>}
        {active && onAck && !alert.acknowledged && (
          <button className="btn mt-2 !px-2.5 !py-1 text-xs" onClick={() => onAck(alert.id)}><Check size={13} /> Acknowledge</button>
        )}
        {active && alert.acknowledged && <span className="mt-1 inline-block text-[11px] text-emerald-400">Acknowledged</span>}
      </div>
    </div>
  );
}
