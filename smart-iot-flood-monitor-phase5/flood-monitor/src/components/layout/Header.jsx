import { Clock, Menu } from 'lucide-react';
import { APP } from '../../lib/constants';
import { fmtDate, fmtDateTime, fmtTime } from '../../lib/format';
import { useMonitoring } from '../../context/MonitoringContext';
import { CONNECTION_META } from './connectionMeta';
import LiveDot from '../ui/LiveDot';
import NotificationCenter from '../NotificationCenter';
import CloudStatusChip from '../cloud/CloudStatusChip';

export default function Header({ onMenu }) {
  const { now, latest, connection, controls } = useMonitoring();
  const conn = CONNECTION_META[connection];
  const live = connection === 'online' || connection === 'degraded';
  return (
    <header className="sticky top-0 z-20 border-b border-white/[0.07] bg-navy-900/80 backdrop-blur-xl">
      <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
        <button className="btn !p-2 lg:hidden" onClick={onMenu} aria-label="Open menu"><Menu size={18} /></button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-extrabold tracking-[0.12em] text-white sm:text-base">{APP.title}</h1>
          <p className="hidden truncate text-xs text-slate-400 sm:block">{APP.subtitle}</p>
        </div>

        <div className="hidden items-center gap-5 md:flex">
          <div className="text-right leading-tight">
            <div className="mono text-lg font-semibold text-white">{fmtTime(now)}</div>
            <div className="text-[11px] text-slate-400">{fmtDate(now)}</div>
          </div>
          <div className="h-9 w-px bg-white/10" />
          <div className="text-right leading-tight">
            <div className="label">Last updated</div>
            <div className="mono text-xs text-slate-200">{latest ? fmtDateTime(latest.ts) : '--'}</div>
          </div>
        </div>

        <CloudStatusChip />
        <NotificationCenter />

        <div
          className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider"
          style={{ color: conn.color, borderColor: `${conn.color}55`, background: `${conn.color}14` }}
        >
          <LiveDot color={conn.color} active={live && !controls.paused} size={8} />
          {controls.paused ? 'Paused' : live ? 'Live' : 'No Signal'}
        </div>
      </div>
      <div className="flex items-center gap-2 border-t border-white/5 px-4 py-1.5 text-[11px] text-slate-400 md:hidden">
        <Clock size={12} /> <span className="mono">{fmtDateTime(now)}</span>
      </div>
    </header>
  );
}
