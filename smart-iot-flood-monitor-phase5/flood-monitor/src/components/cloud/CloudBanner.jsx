import { Link } from 'react-router-dom';
import { CloudOff, Loader2, RefreshCw } from 'lucide-react';
import { useMonitoring } from '../../context/MonitoringContext';

/** Explains problems with the cloud connection and what still works. */
export default function CloudBanner() {
  const { cloud, cloudApi } = useMonitoring();
  if (!cloud.configured || cloud.mode !== 'cloud') return null;

  if (cloud.state === 'error') {
    return (
      <div role="alert" className="mb-4 flex flex-wrap items-start gap-3 rounded-xl border border-red-400/40 bg-red-500/[0.08] px-4 py-3 text-sm text-red-100">
        <CloudOff size={18} className="mt-0.5 shrink-0 text-red-300" />
        <div className="min-w-0 flex-1">
          <div className="font-bold">Firebase problem: {cloud.error?.title ?? 'connection error'}</div>
          <div className="text-red-100/80">{cloud.error?.hint ?? cloud.detail}</div>
          <div className="mt-1 text-xs text-red-200/70">The simulation keeps running. {cloud.pending ? `${cloud.pending} change(s) are kept on this device and will sync once this is fixed.` : 'New data is kept on this device until the problem is fixed.'}</div>
        </div>
        <div className="flex gap-2">
          <button className="btn !py-1.5 text-xs" onClick={() => cloudApi.retry()}><RefreshCw size={14} /> Retry</button>
          <Link className="btn !py-1.5 text-xs" to="/cloud">Details</Link>
        </div>
      </div>
    );
  }
  if (cloud.state === 'offline') {
    return (
      <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-yellow-400/40 bg-yellow-400/[0.07] px-4 py-2.5 text-sm text-yellow-100">
        <CloudOff size={16} className="shrink-0 text-yellow-300" />
        <span className="flex-1">
          <b>Offline.</b> Showing data from this device. {cloud.pending > 0 ? `${cloud.pending} change(s) are waiting and will sync automatically.` : 'New changes will sync automatically when the connection returns.'}
        </span>
      </div>
    );
  }
  if (cloud.hydrating || (cloud.state === 'connecting' && !cloud.hydrated)) {
    return (
      <div role="status" className="mb-4 flex items-center gap-3 rounded-xl border border-sky-400/25 bg-sky-400/[0.06] px-4 py-2.5 text-sm text-sky-100">
        <Loader2 size={16} className="animate-spin text-sky-300" />
        {cloud.hydrating ? 'Loading history from Firestore...' : 'Connecting to Firestore...'}
      </div>
    );
  }
  return null;
}
