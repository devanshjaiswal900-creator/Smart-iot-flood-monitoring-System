import { Link } from 'react-router-dom';
import { Cloud, CloudOff, HardDrive } from 'lucide-react';
import { useMonitoring } from '../../context/MonitoringContext';
import LiveDot from '../ui/LiveDot';
import { cloudMeta } from './cloudMeta';

/** Firebase connection indicator. "Connected" is shown only after the Firestore server answered. */
export default function CloudStatusChip() {
  const { cloud } = useMonitoring();
  const m = cloudMeta(cloud);
  const Icon = m.key === 'local' ? HardDrive : m.key === 'offline' || m.key === 'error' ? CloudOff : Cloud;
  return (
    <Link
      to="/cloud"
      title={cloud.detail}
      data-testid="cloud-chip"
      data-state={m.key}
      className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition hover:brightness-125"
      style={{ color: m.color, borderColor: `${m.color}55`, background: `${m.color}14` }}
    >
      <LiveDot color={m.color} active={m.pulse || m.key === 'connected'} size={8} />
      <Icon size={13} />
      <span className="hidden sm:inline">{m.key === 'local' ? 'Local mode' : `Cloud: ${m.label}`}</span>
      {cloud.mode === 'cloud' && cloud.pending > 0 && <span className="mono rounded bg-black/30 px-1.5 text-[10px] normal-case">{cloud.pending} pending</span>}
    </Link>
  );
}
