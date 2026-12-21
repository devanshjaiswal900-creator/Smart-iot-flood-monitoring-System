import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BellRing, Check, CheckCheck, Download, Search, Trash2 } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { filterAlerts } from '../lib/alertFilter';
import { alertRisk, alertStatus, displayId } from '../lib/alertView';
import { downloadCsv, fmtDateTime } from '../lib/format';
import AlertDetailModal from '../components/AlertDetailModal';
import Card from '../components/ui/Card';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import PageHeader from '../components/ui/PageHeader';
import RiskFilter from '../components/ui/RiskFilter';
import Segmented from '../components/ui/Segmented';
import StatCard from '../components/ui/StatCard';
import StatusPill from '../components/ui/StatusPill';

const STATUSES = [{ value: 'all', label: 'Any status' }, { value: 'active', label: 'Active' }, { value: 'acknowledged', label: 'Acknowledged' }, { value: 'resolved', label: 'Resolved' }];
const SORTS = [{ value: 'newest', label: 'Newest' }, { value: 'oldest', label: 'Oldest' }];

export default function AlertHistory() {
  const { alerts, activeAlerts, actions, suppressedAlerts, prefs, setPref, cloud } = useMonitoring();
  const inCloud = cloud.configured && cloud.mode === 'cloud';
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [confirm, setConfirm] = useState(false);
  const [detailId, setDetailId] = useState(null);

  // a link from a notification (?q=<alert id>) pre-fills the search once
  useEffect(() => {
    if (params.has('q')) {
      setQuery(params.get('q'));
      params.delete('q');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const filtered = useMemo(
    () => filterAlerts(alerts, { risk: prefs.alertRisk, status: prefs.alertStatus, query, sort: prefs.alertSort }),
    [alerts, prefs.alertRisk, prefs.alertStatus, prefs.alertSort, query],
  );
  const unack = activeAlerts.filter((a) => !a.acknowledged).length;
  const critical = alerts.filter((a) => a.kind === 'risk' && a.risk === 'critical').length;
  const detail = alerts.find((a) => a.id === detailId) ?? null;

  const exportCsv = () =>
    downloadCsv(`flood-alerts-${Date.now()}.csv`, filtered.map((a) => ({
      alert_id: a.id, time: new Date(a.ts).toISOString(), risk: alertRisk(a)?.colorName ?? '', water_pct: a.pct ?? '', water_cm: a.waterCm ?? '',
      rain_mm_h: a.rain ?? '', flow_m_s: a.flow ?? '', message: a.message, status: alertStatus(a).label,
    })));

  return (
    <div className="space-y-4">
      <PageHeader icon={BellRing} title="Alert History" description={`Every alert raised by the flood detection system. Stored ${inCloud ? "in Firebase Firestore" : "in this browser"}.`}>
        <button className="btn" onClick={actions.acknowledgeAll} disabled={!unack}><CheckCheck size={16} /> Acknowledge all</button>
        <button className="btn btn-primary" onClick={exportCsv} disabled={!filtered.length}><Download size={16} /> Export CSV</button>
        <button className="btn btn-danger" onClick={() => setConfirm(true)} disabled={!alerts.length}><Trash2 size={16} /> Clear history</button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total alerts" value={alerts.length} icon={BellRing} color="#38bdf8" />
        <StatCard label="Active now" value={activeAlerts.length} icon={BellRing} color={activeAlerts.length ? '#f97316' : '#22c55e'} />
        <StatCard label="Unacknowledged" value={unack} icon={Check} color={unack ? '#eab308' : '#22c55e'} />
        <StatCard label="Critical (RED) raised" value={critical} icon={BellRing} color="#ef4444"
          sub={suppressedAlerts ? `${suppressedAlerts} duplicate(s) suppressed by cooldown` : 'No duplicates suppressed'} />
      </div>

      <Card bodyClass="p-0">
        <div className="space-y-3 border-b border-white/[0.07] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <RiskFilter value={prefs.alertRisk} onChange={(v) => setPref('alertRisk', v)} />
            <Segmented size="sm" value={prefs.alertStatus} onChange={(v) => setPref('alertStatus', v)} options={STATUSES} />
            <Segmented size="sm" value={prefs.alertSort} onChange={(v) => setPref('alertSort', v)} options={SORTS} />
            <div className="relative ml-auto w-full sm:w-72">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input className="input w-full !pl-9" placeholder="Search id, message, risk..." value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search alerts" />
            </div>
          </div>
          <div className="text-xs text-slate-500">Showing {filtered.length} of {alerts.length} alerts</div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center text-sm text-slate-400">
            {alerts.length === 0 ? 'No alerts yet. Run the Warning or Critical scenario on the Flood Simulation page.' : 'No alerts match the current search and filters.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead>
                <tr className="label border-b border-white/[0.07]">
                  <th className="px-4 py-3">Alert ID</th><th className="px-4 py-3">Date / time</th><th className="px-4 py-3">Risk</th>
                  <th className="px-4 py-3">Water level</th><th className="px-4 py-3">Rain</th><th className="px-4 py-3">Flow</th>
                  <th className="px-4 py-3">Message</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a) => {
                  const risk = alertRisk(a);
                  const st = alertStatus(a);
                  return (
                    <tr key={a.id} className="border-b border-white/5 align-top transition hover:bg-white/[0.03]">
                      <td className="mono whitespace-nowrap px-4 py-3 text-[11px] text-slate-400">{displayId(a.id)}</td>
                      <td className="mono whitespace-nowrap px-4 py-3 text-xs text-slate-300">{fmtDateTime(a.ts)}</td>
                      <td className="px-4 py-3">{risk ? <StatusPill color={risk.hex}>{risk.colorName}</StatusPill> : <span className="text-slate-600">-</span>}</td>
                      <td className="mono whitespace-nowrap px-4 py-3 text-xs text-slate-200">{a.pct != null ? <>{a.pct.toFixed(1)}%<br /><span className="text-slate-500">{a.waterCm?.toFixed(0)} cm</span></> : '-'}</td>
                      <td className="mono whitespace-nowrap px-4 py-3 text-xs text-slate-300">{a.rain != null ? `${a.rain.toFixed(1)} mm/h` : '-'}</td>
                      <td className="mono whitespace-nowrap px-4 py-3 text-xs text-slate-300">{a.flow != null ? `${a.flow.toFixed(2)} m/s` : '-'}</td>
                      <td className="max-w-sm px-4 py-3">
                        <div className="font-semibold text-slate-100">{a.title}</div>
                        <div className="text-xs leading-relaxed text-slate-400">{a.message}</div>
                        {a.repeats > 0 && <div className="mt-0.5 text-[11px] text-slate-500">Re-entered {a.repeats}× within cooldown</div>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusPill color={st.color}>{st.label}</StatusPill>
                        {cloud.pendingIds.has(`a:${a.id}`) && <span title="Saved on this device, not yet confirmed by the cloud" className="ml-1.5 rounded bg-yellow-400/15 px-1.5 text-[10px] font-semibold text-yellow-200">local</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button className="btn !px-2.5 !py-1 text-xs" onClick={() => setDetailId(a.id)}>Details</button>
                        {st.id === 'active' && (
                          <button className="btn ml-1.5 !px-2.5 !py-1 text-xs" onClick={() => actions.acknowledgeAlert(a.id)}><Check size={13} /> Ack</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <AlertDetailModal alert={detail} onClose={() => setDetailId(null)} onAcknowledge={actions.acknowledgeAlert} />
      <ConfirmDialog open={confirm} title="Clear the entire alert history?"
        message={`This permanently deletes all ${alerts.length} alerts stored ${inCloud ? 'in your Firestore database' : 'in this browser'}. Notifications are kept. This cannot be undone.`}
        confirmLabel="Clear alert history"
        onCancel={() => setConfirm(false)}
        onConfirm={() => { actions.clearAlerts(); setConfirm(false); }} />
    </div>
  );
}
