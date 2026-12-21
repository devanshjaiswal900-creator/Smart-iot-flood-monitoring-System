import { NavLink } from 'react-router-dom';
import { Droplets, X } from 'lucide-react';
import { NAV_ITEMS } from './navItems';
import { CONNECTION_META } from './connectionMeta';
import { useMonitoring } from '../../context/MonitoringContext';
import { RIVER } from '../../lib/constants';
import LiveDot from '../ui/LiveDot';
import { cloudMeta } from '../cloud/cloudMeta';

export default function Sidebar({ open, onClose }) {
  const { connection, risk, activeAlerts, unreadCount, cloud } = useMonitoring();
  const cm = cloudMeta(cloud);
  const conn = CONNECTION_META[connection];
  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden" onClick={onClose} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-white/[0.07] bg-navy-900/95 backdrop-blur-xl transition-transform duration-300 lg:static lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-5">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-lg shadow-sky-500/30">
              <Droplets size={22} />
            </span>
            <div className="leading-tight">
              <div className="text-sm font-extrabold tracking-wider text-white">FLOOD WATCH</div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">IoT Control Centre</div>
            </div>
          </div>
          <button className="btn !p-1.5 lg:hidden" onClick={onClose} aria-label="Close menu"><X size={16} /></button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          <div className="label px-3 pb-2">Navigation</div>
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'border-sky-400/30 bg-sky-400/10 text-white shadow-inner'
                    : 'border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={18} className={isActive ? 'text-sky-300' : 'text-slate-500 group-hover:text-slate-300'} />
                  <span className="flex-1">{label}</span>
                  {to === '/alerts' && activeAlerts.length > 0 && (
                    <span className="mono rounded-full bg-red-500/90 px-2 py-0.5 text-[10px] font-bold text-white">{activeAlerts.length}</span>
                  )}
                  {to === '/notifications' && unreadCount > 0 && (
                    <span className="mono rounded-full bg-sky-500/90 px-2 py-0.5 text-[10px] font-bold text-white">{unreadCount}</span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="m-3 space-y-2 rounded-xl border border-white/[0.07] bg-navy-800/70 p-3">
          <div className="flex items-center justify-between">
            <span className="label">Station</span>
            <span className="text-[11px] text-slate-300">{RIVER.stationName}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="label">Link</span>
            <span className="flex items-center gap-2 text-xs font-semibold" style={{ color: conn.color }}>
              <LiveDot color={conn.color} active={connection === 'online'} size={8} /> {conn.label}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="label">Cloud</span>
            <span className="text-xs font-semibold" style={{ color: cm.color }}>{cm.short}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="label">Risk</span>
            <span className="text-xs font-bold" style={{ color: risk.hex }}>{risk.colorName}</span>
          </div>
        </div>
      </aside>
    </>
  );
}
