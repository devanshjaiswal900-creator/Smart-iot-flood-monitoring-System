import { Link } from 'react-router-dom';
import { Check, ExternalLink, Trash2 } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { RISK_LEVELS } from '../lib/constants';
import { alertRisk, alertStatus } from '../lib/alertView';
import EntryDetails from './EntryDetails';
import Modal from './ui/Modal';

/** Details of the notification the user clicked. Shows the live status of the underlying alert. */
export default function NotificationDetailModal() {
  const { selectedNotification: n, alerts, actions } = useMonitoring();
  if (!n) return null;
  const alert = alerts.find((a) => a.id === n.alertId);
  const status = alert ? alertStatus(alert) : { id: 'gone', label: 'Removed from history', color: '#64748b' };
  const risk = (alert && alertRisk(alert)) || RISK_LEVELS.find((l) => l.id === n.risk) || null;
  return (
    <Modal open onClose={actions.closeNotification} title={n.title}
      footer={<>
        {alert && status.id === 'active' && (
          <button className="btn btn-primary" onClick={() => actions.acknowledgeAlert(alert.id)}><Check size={15} /> Acknowledge alert</button>
        )}
        {alert && (
          <Link className="btn" to={`/alerts?q=${encodeURIComponent(alert.id)}`} onClick={actions.closeNotification}><ExternalLink size={15} /> Open in Alert History</Link>
        )}
        <button className="btn" onClick={() => actions.dismissNotification(n.id)}><Trash2 size={15} /> Dismiss</button>
        <button className="btn" onClick={actions.closeNotification}>Close</button>
      </>}>
      <EntryDetails
        id={n.alertId} ts={n.ts} risk={risk} pct={n.pct} cm={n.waterCm} rain={n.rain} flow={n.flow}
        message={n.message} details={n.details} status={status}
        extra={<p className="text-[11px] text-slate-500">In-app notification only. Mobile push notifications are planned for a later phase.</p>}
      />
    </Modal>
  );
}
