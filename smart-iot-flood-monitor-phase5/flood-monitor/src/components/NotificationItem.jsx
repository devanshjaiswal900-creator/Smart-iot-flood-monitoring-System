import { AlertTriangle, BellRing, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';
import { SEVERITY } from '../lib/constants';
import { fmtDateTime, fmtTime } from '../lib/format';

const ICONS = { info: Info, watch: BellRing, warning: AlertTriangle, critical: ShieldAlert };

/** One in-app notification. Unread ones are highlighted with a dot and a coloured edge. */
export default function NotificationItem({ n, onOpen, onRead, onDismiss, compact = false, pending = false }) {
  const recovery = n.kind === 'recovery';
  const color = recovery ? '#22c55e' : SEVERITY[n.severity]?.hex ?? '#38bdf8';
  const Icon = recovery ? CheckCircle2 : ICONS[n.severity] ?? Info;
  return (
    <div
      className={`group relative flex gap-3 rounded-xl border p-3 transition ${n.read ? 'border-white/[0.05] bg-navy-900/30 opacity-70 hover:opacity-100' : 'border-white/[0.12] bg-sky-400/[0.07]'}`}
      style={n.read ? undefined : { borderLeft: `3px solid ${color}` }}
      data-read={n.read ? 'true' : 'false'}
    >
      <button type="button" className="flex min-w-0 flex-1 gap-3 text-left" onClick={() => onOpen(n.id)} aria-label={`Open notification: ${n.title}`}>
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ background: `${color}22`, color }}><Icon size={16} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            {!n.read && <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400 shadow-[0_0_6px_#38bdf8]" aria-label="Unread" />}
            <span className={`truncate text-sm ${n.read ? 'font-medium text-slate-300' : 'font-bold text-white'}`}>{n.title}</span>
            {pending && <span title="Saved on this device, not yet confirmed by the cloud" className="shrink-0 rounded bg-yellow-400/15 px-1.5 text-[10px] font-semibold text-yellow-200">local</span>}
            <span className="mono ml-auto shrink-0 text-[11px] text-slate-500">{compact ? fmtTime(n.ts) : fmtDateTime(n.ts)}</span>
          </span>
          <span className={`mt-0.5 block text-xs leading-relaxed text-slate-400 ${compact ? 'line-clamp-2' : ''}`}>{n.message}</span>
        </span>
      </button>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {!n.read && onRead && (
          <button className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-400/10" onClick={() => onRead(n.id)}>Mark read</button>
        )}
        {onDismiss && (
          <button className="rounded-md p-1 text-slate-500 hover:bg-white/10 hover:text-slate-200" onClick={() => onDismiss(n.id)} aria-label="Dismiss notification"><X size={14} /></button>
        )}
      </div>
    </div>
  );
}
