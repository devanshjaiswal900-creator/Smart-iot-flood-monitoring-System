import { Info, X } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';

/** Dismissible notices about browser storage (unavailable, full, corrupted data reset). */
export default function StorageNotices() {
  const { storage, actions } = useMonitoring();
  if (!storage.notices.length) return null;
  return (
    <div className="mb-4 space-y-2">
      {storage.notices.map((n) => (
        <div key={n.id} role="status" className="flex items-start gap-3 rounded-xl border border-yellow-400/30 bg-yellow-400/[0.07] px-4 py-2.5 text-sm text-yellow-100">
          <Info size={16} className="mt-0.5 shrink-0 text-yellow-300" />
          <span className="flex-1">{n.text}</span>
          <button className="text-yellow-300/70 hover:text-yellow-100" onClick={() => actions.dismissNotice(n.id)} aria-label="Dismiss notice"><X size={16} /></button>
        </div>
      ))}
    </div>
  );
}
