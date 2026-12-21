import { fmtDateTime } from '../lib/format';
import { displayId } from '../lib/alertView';
import StatusPill from './ui/StatusPill';

const Field = ({ label, children }) => (
  <div className="rounded-lg border border-white/[0.06] bg-navy-900/50 px-3 py-2">
    <div className="label">{label}</div>
    <div className="mono mt-0.5 text-sm font-semibold text-slate-100">{children}</div>
  </div>
);

/** Full details of an alert or notification: id, time, level, rain, flow, risk, message, status. */
export default function EntryDetails({ id, ts, risk, pct, cm, rain, flow, message, details, status, extra }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {risk && <StatusPill color={risk.hex}>{risk.colorName} · {risk.label}</StatusPill>}
        {status && <StatusPill color={status.color}>{status.label}</StatusPill>}
      </div>
      <p className="text-sm font-semibold leading-relaxed text-white">{message}</p>
      {details && <p className="mono text-xs text-slate-400">{details}</p>}
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Alert ID">{displayId(id)}</Field>
        <Field label="Date and time">{fmtDateTime(ts)}</Field>
        <Field label="Water level">{pct != null ? `${pct.toFixed(1)}% · ${cm != null ? cm.toFixed(0) : '-'} cm` : '-'}</Field>
        <Field label="Rainfall">{rain != null ? `${rain.toFixed(1)} mm/h` : '-'}</Field>
        <Field label="Water flow">{flow != null ? `${flow.toFixed(2)} m/s` : '-'}</Field>
        <Field label="Risk classification">{risk ? `${risk.colorName} / ${risk.label}` : '-'}</Field>
      </div>
      {extra}
    </div>
  );
}
