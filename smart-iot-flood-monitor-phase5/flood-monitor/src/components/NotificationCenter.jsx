import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellOff, CheckCheck, Trash2 } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import ConfirmDialog from './ui/ConfirmDialog';
import NotificationItem from './NotificationItem';

/** Bell button in the header with unread badge and a dropdown of recent notifications. */
export default function NotificationCenter() {
  const { notifications, unreadCount, actions, cloud } = useMonitoring();
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const recent = notifications.slice(0, 15);
  return (
    <div className="relative" ref={ref}>
      <button className="btn relative !p-2" onClick={() => setOpen((o) => !o)} aria-label={`Notifications, ${unreadCount} unread`} aria-expanded={open}>
        <Bell size={18} className={unreadCount ? 'text-sky-300' : undefined} />
        {unreadCount > 0 && (
          <span className="mono absolute -right-1.5 -top-1.5 grid min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-[18px] text-white" data-testid="unread-badge">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="card fixed inset-x-3 top-16 z-50 flex max-h-[80vh] animate-fade-up flex-col !bg-navy-850 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[26rem]" role="menu">
          <div className="flex items-center gap-2 border-b border-white/[0.07] px-4 py-3">
            <h3 className="text-sm font-bold text-white">Notifications</h3>
            {unreadCount > 0 && <span className="rounded-full bg-sky-400/20 px-2 py-0.5 text-[11px] font-bold text-sky-200">{unreadCount} unread</span>}
            <div className="ml-auto flex gap-1">
              <button className="btn !px-2 !py-1 text-xs" onClick={actions.markAllNotificationsRead} disabled={!unreadCount}><CheckCheck size={14} /> All read</button>
              <button className="btn !px-2 !py-1 text-xs" onClick={() => setConfirmClear(true)} disabled={!notifications.length} aria-label="Clear notifications"><Trash2 size={14} /></button>
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {recent.length === 0 ? (
              <div className="grid place-items-center gap-2 py-10 text-center text-sm text-slate-400">
                <BellOff size={26} className="text-slate-600" />
                No notifications yet. They appear here when the flood risk changes.
              </div>
            ) : (
              recent.map((n) => (
                <NotificationItem key={n.id} n={n} compact pending={cloud.pendingIds.has(`n:${n.id}`)}
                  onOpen={(id) => { actions.openNotification(id); setOpen(false); }}
                  onRead={actions.markNotificationRead} onDismiss={actions.dismissNotification} />
              ))
            )}
          </div>

          <div className="border-t border-white/[0.07] px-4 py-2.5">
            <div className="flex items-center justify-between text-xs">
              <Link to="/notifications" onClick={() => setOpen(false)} className="font-semibold text-sky-300 hover:underline">View all notifications</Link>
              <Link to="/alerts" onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-200">Alert history</Link>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">In-app notifications only. Mobile push is not enabled yet.</p>
          </div>
        </div>
      )}

      <ConfirmDialog open={confirmClear} title="Clear all notifications?"
        message="This removes every notification from the notification centre. Your alert history is not affected."
        confirmLabel="Clear notifications"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => { actions.clearNotifications(); setConfirmClear(false); }} />
    </div>
  );
}
