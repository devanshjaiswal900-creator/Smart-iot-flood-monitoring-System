import { Check } from 'lucide-react';
import { alertRisk, alertStatus } from '../lib/alertView';
import EntryDetails from './EntryDetails';
import Modal from './ui/Modal';

export default function AlertDetailModal({ alert, onClose, onAcknowledge }) {
  if (!alert) return null;
  const status = alertStatus(alert);
  const canAck = status.id === 'active';
  return (
    <Modal open onClose={onClose} title={alert.title}
      footer={<>
        {canAck && <button className="btn btn-primary" onClick={() => onAcknowledge(alert.id)}><Check size={15} /> Acknowledge</button>}
        <button className="btn" onClick={onClose}>Close</button>
      </>}>
      <EntryDetails
        id={alert.id} ts={alert.ts} risk={alertRisk(alert)} pct={alert.pct} cm={alert.waterCm} rain={alert.rain} flow={alert.flow}
        message={alert.message} details={alert.details} status={status}
        extra={alert.repeats > 0 ? <p className="text-xs text-slate-400">Re-entered {alert.repeats}× within the cooldown window (no duplicate alert created).</p> : null}
      />
    </Modal>
  );
}
