import { Cloud, HardDrive } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { fmtTime } from '../lib/format';
import StatusPill from './ui/StatusPill';

/** Where the data is saved: Firestore (with sync progress) or this browser. */
export default function StorageStatus() {
  const { storage, cloud } = useMonitoring();
  if (cloud.configured && cloud.mode === 'cloud') {
    if (cloud.pending > 0) return <StatusPill color="#eab308">{cloud.pending} not yet synced to cloud</StatusPill>;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-400" title="Data is stored in Firebase Firestore">
        <Cloud size={13} /> {cloud.state === 'connected' ? `Cloud synced${cloud.lastSyncAt ? ` ${fmtTime(cloud.lastSyncAt)}` : ''}` : `Cloud ${cloud.state}`}
      </span>
    );
  }
  if (!storage.available) return <StatusPill color="#eab308">Storage unavailable</StatusPill>;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-400" title="Data is kept in this browser (localStorage)">
      <HardDrive size={13} />
      {storage.lastSavedAt ? `Saved locally ${fmtTime(storage.lastSavedAt)}` : 'Saved locally'}
    </span>
  );
}
