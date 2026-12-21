import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Database, Download, Radio, Trash2 } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { RISK_LEVELS } from '../lib/constants';
import { downloadCsv, fmtDateTime, fmtTime } from '../lib/format';
import { paginate, queryReadings } from '../lib/readings';
import Card from '../components/ui/Card';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import PageHeader from '../components/ui/PageHeader';
import RiskFilter from '../components/ui/RiskFilter';
import Segmented from '../components/ui/Segmented';
import StatCard from '../components/ui/StatCard';
import StatusPill from '../components/ui/StatusPill';
import StorageStatus from '../components/StorageStatus';

const RANGES = [{ value: 0, label: 'All' }, ...[5, 15, 30, 60].map((m) => ({ value: m, label: `${m} min` }))];
const SORTS = [{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }];
const SIZES = [10, 25, 50, 100];

export default function HistoricalData() {
  const { readings, now, prefs, setPref, actions, storage, cloud } = useMonitoring();
  const inCloud = cloud.configured && cloud.mode === 'cloud';
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState(false);

  const rows = useMemo(
    () => queryReadings(readings, { risk: prefs.historyRisk, minutes: prefs.historyRange, nowMs: now, sort: prefs.historySort }),
    [readings, now, prefs.historyRisk, prefs.historyRange, prefs.historySort],
  );
  const pg = paginate(rows, page, prefs.historyPageSize);
  useEffect(() => setPage(1), [prefs.historyRisk, prefs.historyRange, prefs.historySort, prefs.historyPageSize]);

  const exportCsv = () =>
    downloadCsv(`flood-history-${Date.now()}.csv`, rows.map((r) => ({
      timestamp: new Date(r.t).toISOString(), water_level_pct: r.pct, water_level_cm: r.cm, rainfall_mm_h: r.rain, flow_m_s: r.flow,
      risk: RISK_LEVELS.find((l) => l.id === r.risk)?.colorName,
    })));

  const first = pg.total ? (pg.page - 1) * prefs.historyPageSize + 1 : 0;
  const last = Math.min(pg.total, pg.page * prefs.historyPageSize);

  return (
    <div className="space-y-4">
      <PageHeader icon={Database} title="Historical Data" description={inCloud ? 'Readings stored in Firebase Firestore. New readings are added automatically.' : 'Every stored reading from the simulated sensors. New readings are added automatically.'}>
        <StorageStatus />
        <button className="btn btn-primary" onClick={exportCsv} disabled={!rows.length}><Download size={16} /> Export CSV</button>
        <button className="btn btn-danger" onClick={() => setConfirm(true)} disabled={!readings.length}><Trash2 size={16} /> Clear data</button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Stored readings" value={readings.length} icon={Database} color="#38bdf8" sub="Keeps the newest 5000" />
        <StatCard label="Matching filters" value={rows.length} icon={Database} color="#a78bfa" />
        <StatCard label="Oldest" value={readings.length ? fmtTime(readings[0].t) : '-'} icon={Database} color="#94a3b8"
          sub={readings.length ? fmtDateTime(readings[0].t) : 'No data yet'} />
        <StatCard label={inCloud ? 'Loaded from cloud' : 'Restored on start'} value={inCloud ? readings.length : storage.restored.readings} icon={Radio} color="#22c55e" sub={inCloud ? 'Last 60 min, older on demand' : 'From the previous session'} />
      </div>

      <Card bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.07] p-4">
          <Segmented size="sm" value={prefs.historyRange} onChange={(v) => setPref('historyRange', v)} options={RANGES} />
          <RiskFilter value={prefs.historyRisk} onChange={(v) => setPref('historyRisk', v)} />
          <Segmented size="sm" value={prefs.historySort} onChange={(v) => setPref('historySort', v)} options={SORTS} />
          <label className="ml-auto flex items-center gap-2 text-xs text-slate-400">
            Rows
            <select className="input !py-1" value={prefs.historyPageSize} onChange={(e) => setPref('historyPageSize', Number(e.target.value))}>
              {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        </div>

        {rows.length === 0 ? (
          <div className="px-6 py-16 text-center text-sm text-slate-400">
            {readings.length === 0 ? 'No readings stored yet. The simulation adds them automatically.' : 'No readings match the current filters.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="label border-b border-white/[0.07]">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3 text-right">Water level (%)</th>
                  <th className="px-4 py-3 text-right">Water level (cm)</th>
                  <th className="px-4 py-3 text-right">Rainfall (mm/h)</th>
                  <th className="px-4 py-3 text-right">Flow (m/s)</th>
                  <th className="px-4 py-3">Risk</th>
                  <th className="px-4 py-3">Simulation</th>
                  {inCloud && <th className="px-4 py-3">Sync</th>}
                </tr>
              </thead>
              <tbody>
                {pg.items.map((r) => {
                  const level = RISK_LEVELS.find((l) => l.id === r.risk);
                  return (
                    <tr key={r.id} className="border-b border-white/5 transition hover:bg-white/[0.03]">
                      <td className="mono whitespace-nowrap px-4 py-2.5 text-xs text-slate-300">{fmtDateTime(r.t)}</td>
                      <td className="mono px-4 py-2.5 text-right font-semibold text-white">{r.pct.toFixed(1)}</td>
                      <td className="mono px-4 py-2.5 text-right text-slate-300">{r.cm.toFixed(0)}</td>
                      <td className="mono px-4 py-2.5 text-right text-slate-300">{r.rain.toFixed(1)}</td>
                      <td className="mono px-4 py-2.5 text-right text-slate-300">{r.flow.toFixed(2)}</td>
                      <td className="px-4 py-2.5"><StatusPill color={level.hex}>{level.colorName}</StatusPill></td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-400">{r.mode ? `${r.mode}${r.scn ? ` · ${r.scn}` : ''}` : '-'}</td>
                      {inCloud && (
                        <td className="px-4 py-2.5 text-xs">
                          {cloud.pendingIds.has(`r:${r.id}`)
                            ? <span className="rounded bg-yellow-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-yellow-200" title="Saved on this device, not yet confirmed by the cloud">local</span>
                            : <span className="text-emerald-400">cloud</span>}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-3 text-xs text-slate-400">
          <span>Showing {first}–{last} of {pg.total}</span>
          {inCloud && (
            <button className="btn !py-1 text-xs" disabled={!cloud.canLoadOlder || loadingOlder || cloud.state === 'error'}
              onClick={async () => { setLoadingOlder(true); await actions.loadOlderReadings(); setLoadingOlder(false); }}>
              {loadingOlder ? 'Loading...' : cloud.canLoadOlder ? 'Load older readings from cloud' : 'No older readings'}
            </button>
          )}
          <div className="flex items-center gap-2">
            <button className="btn !px-2 !py-1" onClick={() => setPage(pg.page - 1)} disabled={pg.page <= 1} aria-label="Previous page"><ChevronLeft size={15} /></button>
            <span className="mono">Page {pg.page} / {pg.pages}</span>
            <button className="btn !px-2 !py-1" onClick={() => setPage(pg.page + 1)} disabled={pg.page >= pg.pages} aria-label="Next page"><ChevronRight size={15} /></button>
          </div>
        </div>
      </Card>

      <ConfirmDialog open={confirm} title="Clear all historical readings?"
        message={`This deletes every stored reading from ${inCloud ? 'your Firestore database and this device' : 'this browser'}, including the data used by Analytics. Alert history and notifications are not affected. New readings keep arriving afterwards.`}
        confirmLabel="Clear readings"
        onCancel={() => setConfirm(false)}
        onConfirm={() => { actions.clearReadings(); setConfirm(false); }} />
    </div>
  );
}
