import { useMemo } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { BarChart3, CloudRain, Download, Gauge, Minus, PieChart as PieIcon, TrendingDown, TrendingUp, Waves, Wind } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { RISK_LEVELS, THRESHOLDS, getRiskLevel } from '../lib/constants';
import { downloadCsv, fmtDateTime } from '../lib/format';
import {
  downsample, makeTimeAxis, riskDistribution, rowFromReading, selectWindow, timeWeightedAverage, withGaps,
} from '../lib/readings';
import { STABLE_PCT_PER_MIN, computeTrend, riseSeries, trendPoints } from '../lib/trend';
import Card from '../components/ui/Card';
import PageHeader from '../components/ui/PageHeader';
import Segmented from '../components/ui/Segmented';
import StatCard from '../components/ui/StatCard';
import StatusPill from '../components/ui/StatusPill';
import LiveChart from '../components/charts/LiveChart';
import StorageStatus from '../components/StorageStatus';

const FILTERS = [5, 15, 30, 60].map((m) => ({ value: m, label: `Last ${m} min` }));
const TREND_META = {
  rising: { label: 'Rising', color: '#f97316', Icon: TrendingUp },
  falling: { label: 'Falling', color: '#38bdf8', Icon: TrendingDown },
  stable: { label: 'Stable', color: '#22c55e', Icon: Minus },
  unknown: { label: 'Collecting data', color: '#64748b', Icon: Minus },
};
const signed = (v, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;
const WARN_PCT = THRESHOLDS.warningFrom;
const CRIT_PCT = THRESHOLDS.criticalAbove;

export default function Analytics() {
  const { readings, history, latest, now, prefs, setPref } = useMonitoring();
  const minutes = prefs.analyticsRange;

  // every number and chart below is derived from the stored simulation readings in this window
  const win = useMemo(() => selectWindow(readings, now, minutes), [readings, now, minutes]);
  const rows = useMemo(() => {
    const rise = riseSeries(win);
    return win.map((r, i) => ({ ...rowFromReading(r), pct: r.pct, rise: rise[i] }));
  }, [win]);
  const chartRows = useMemo(() => withGaps(downsample(rows, 360)), [rows]);
  const axis = useMemo(() => makeTimeAxis(now, minutes), [now, minutes]);

  const stats = useMemo(() => {
    if (!win.length) return null;
    const pcts = win.map((r) => r.pct);
    return {
      min: Math.min(...pcts),
      max: Math.max(...pcts),
      avg: timeWeightedAverage(win, 'pct', now),
      peakRain: Math.max(...win.map((r) => r.rain)),
      avgFlow: timeWeightedAverage(win, 'flow', now),
      peakFlow: Math.max(...win.map((r) => r.flow)),
    };
  }, [win, now]);

  const trend = useMemo(() => computeTrend(trendPoints(history)), [history]);
  const dist = useMemo(() => riskDistribution(win, now), [win, now]);
  const pie = RISK_LEVELS.map((l) => ({ id: l.id, name: `${l.colorName} · ${l.label}`, value: dist.ms[l.id], color: l.hex, share: dist.total ? (dist.ms[l.id] / dist.total) * 100 : 0 }));

  const exportCsv = () =>
    downloadCsv(`flood-analytics-last-${minutes}min.csv`, win.map((r) => ({
      timestamp: new Date(r.t).toISOString(), water_level_pct: r.pct, water_level_cm: r.cm, rainfall_mm_h: r.rain, flow_m_s: r.flow, risk: r.risk,
    })));

  const tm = TREND_META[trend.direction];
  const empty = `No readings in the last ${minutes} minutes yet. They appear here automatically as the simulation runs.`;

  return (
    <div className="space-y-4">
      <PageHeader icon={BarChart3} title="Analytics" description={`Based on ${win.length} stored simulation readings from the last ${minutes} minutes.`}>
        <StorageStatus />
        <Segmented value={minutes} onChange={(v) => setPref('analyticsRange', v)} options={FILTERS} />
        <button className="btn btn-primary" onClick={exportCsv} disabled={!win.length}><Download size={16} /> Export CSV</button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Water level now" value={latest.water.percentage.toFixed(1)} unit="%" icon={Waves} color={getRiskLevel(latest.water.percentage).hex}
          sub={`${latest.water.heightCm.toFixed(0)} cm · matches the dashboard`} />
        <StatCard label="Level min / avg / max" value={stats ? `${stats.min.toFixed(0)} / ${stats.avg.toFixed(0)} / ${stats.max.toFixed(0)}` : '-'} unit="%" icon={Waves} color="#38bdf8"
          sub={stats ? `${(stats.min * 5).toFixed(0)} / ${(stats.avg * 5).toFixed(0)} / ${(stats.max * 5).toFixed(0)} cm (average is time-weighted)` : 'No data in range'} />
        <StatCard label="Peak rainfall" value={stats ? stats.peakRain.toFixed(1) : '-'} unit="mm/h" icon={CloudRain} color="#60a5fa" />
        <StatCard label="Flow avg / peak" value={stats ? `${stats.avgFlow.toFixed(2)} / ${stats.peakFlow.toFixed(2)}` : '-'} unit="m/s" icon={Wind} color="#a78bfa" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Water Level Trend" subtitle="From the newest live readings" icon={tm.Icon}
          action={<StatusPill color={tm.color}>{tm.label}</StatusPill>}>
          <div className="flex items-center gap-5">
            <span className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl" style={{ background: `${tm.color}1f`, color: tm.color }}>
              <tm.Icon size={40} />
            </span>
            <div>
              <div className="mono text-3xl font-extrabold text-white" style={{ color: tm.color }}>
                {trend.direction === 'unknown' ? '--' : `${signed(trend.ratePctPerMin)} %/min`}
              </div>
              <div className="mono text-sm text-slate-300">
                {trend.direction === 'unknown' ? 'Needs at least 3 live readings' : `${signed(trend.rateCmPerMin, 0)} cm/min`}
              </div>
              <p className="mt-1 text-xs text-slate-500">Per simulated minute, from the last {trend.points} live readings. Stable means under ±{STABLE_PCT_PER_MIN} %/min.</p>
            </div>
          </div>
        </Card>

        <Card title="Flood Risk Distribution" subtitle="Share of time in each risk state" icon={PieIcon}>
          {dist.total === 0 ? (
            <div className="grid h-[180px] place-items-center rounded-xl border border-dashed border-white/10 px-4 text-center text-sm text-slate-500">{empty}</div>
          ) : (
            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <div className="h-[180px] w-full sm:w-1/2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pie.filter((d) => d.value > 0)} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="92%" paddingAngle={2} stroke="none" isAnimationActive={false}>
                      {pie.filter((d) => d.value > 0).map((d) => <Cell key={d.id} fill={d.color} />)}
                    </Pie>
                    <Tooltip formatter={(v, n) => [`${(v / 60000).toFixed(1)} min`, n]} contentStyle={{ background: '#0a1122', border: '1px solid #ffffff1a', borderRadius: 8, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="w-full space-y-2 sm:w-1/2">
                {pie.map((d) => (
                  <li key={d.id} className="flex items-center gap-2 text-sm">
                    <span className="h-3 w-3 rounded-sm" style={{ background: d.color }} />
                    <span className="flex-1 text-slate-300">{d.name}</span>
                    <span className="mono font-semibold text-white">{d.share.toFixed(0)}%</span>
                    <span className="mono w-14 text-right text-xs text-slate-500">{(d.value / 60000).toFixed(1)} min</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      <Card title="Water Level History" subtitle="Percentage of river capacity (left) and centimetres (right)" icon={Waves}>
        <LiveChart type="line" data={chartRows} dataKey="pct" name="Water level" unit="%" color="#38bdf8" height={300} timeAxis={axis}
          domain={[0, 100]} rightAxis={{ domain: [0, 500], unit: ' cm' }} emptyText={empty}
          refLines={[{ y: WARN_PCT, color: '#eab308', label: 'YELLOW 50%' }, { y: CRIT_PCT, color: '#ef4444', label: 'RED 75%' }]}
          tooltipExtra={(row) => (row.cm != null ? [{ name: 'Water level', value: row.cm, unit: ' cm', digits: 0 }] : [])} />
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Rainfall History" subtitle="Intensity, mm/hour" icon={CloudRain}>
          <LiveChart type="area" data={chartRows} dataKey="rain" name="Rainfall" unit=" mm/h" color="#60a5fa" height={240} timeAxis={axis}
            domain={[0, (max) => Math.max(20, Math.ceil(max / 10) * 10)]} emptyText={empty} />
        </Card>
        <Card title="Water Flow History" subtitle="Flow speed, m/s" icon={Wind}>
          <LiveChart type="line" data={chartRows} dataKey="flow" name="Flow speed" unit=" m/s" color="#a78bfa" height={240} digits={2} timeAxis={axis}
            domain={[0, (max) => Math.max(5, Math.ceil(max))]} emptyText={empty} />
        </Card>
      </div>

      <Card title="Rate of Water-Level Change" subtitle="cm per simulated minute (3-reading window)" icon={Gauge}>
        <LiveChart type="area" data={chartRows} dataKey="rise" name="Rate of change" unit=" cm/min" color="#f97316" height={220} timeAxis={axis}
          emptyText="Not enough continuous readings yet." />
      </Card>

      {win.length > 0 && (
        <p className="text-xs text-slate-500">
          Range: {fmtDateTime(win[0].t)} to {fmtDateTime(win[win.length - 1].t)}. Charts show at most 360 points; statistics use every stored reading.
        </p>
      )}
    </div>
  );
}
