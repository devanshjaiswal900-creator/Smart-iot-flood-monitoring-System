import { useMemo } from 'react';
import { ArrowDown, ArrowUp, CloudLightning, CloudRain, Gauge, Waves, Wifi, Wrench } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { RIVER, THRESHOLDS } from '../lib/constants';
import { SCENARIOS } from '../simulation/environment';
import { toSeries } from '../lib/series';
import { rainClass } from '../lib/weather';
import Card from '../components/ui/Card';
import PageHeader from '../components/ui/PageHeader';
import Segmented from '../components/ui/Segmented';
import StatusPill from '../components/ui/StatusPill';
import RiverGauge from '../components/charts/RiverGauge';
import RiskGauge from '../components/charts/RiskGauge';
import LiveChart from '../components/charts/LiveChart';
import QuickScenarios from '../components/simulation/QuickScenarios';
import SimulationControlBar from '../components/simulation/SimulationControlBar';
import ManualReadingsPanel from '../components/simulation/ManualReadingsPanel';
import AutoSimulationCard from '../components/simulation/AutoSimulationCard';

const WARN_CM = (THRESHOLDS.warningFrom / 100) * RIVER.maxCapacityCm;
const CRIT_CM = (THRESHOLDS.criticalAbove / 100) * RIVER.maxCapacityCm;

export default function FloodSimulation() {
  const { latest, readings, risk, controls, actions } = useMonitoring();
  const series = useMemo(() => toSeries(readings, 120), [readings]);
  if (!latest) return null;
  const { water, rain, flow } = latest;
  const rc = rainClass(rain.intensityMmH);

  return (
    <div className="space-y-4">
      <PageHeader icon={CloudLightning} title="Flood Simulation" description="Drive the virtual river. Everything on the dashboard, sensors and alerts follows these controls.">
        <StatusPill color={risk.hex}>{risk.colorName} · {risk.label}</StatusPill>
        <StatusPill color="#38bdf8">Sampling every {controls.monitoring.intervalSec} s</StatusPill>
      </PageHeader>

      <QuickScenarios />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4">
          <SimulationControlBar />
          <ManualReadingsPanel />
        </div>

        <div className="space-y-4 xl:col-span-2">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card title="Virtual River" subtitle={RIVER.stationName} icon={Waves}>
              <RiverGauge heightCm={water.heightCm} distanceCm={water.distanceCm} risk={risk} className="mx-auto w-full max-w-[320px]" />
            </Card>
            <Card title="Flood Risk" subtitle="Classified from water level only" icon={CloudLightning}>
              <RiskGauge pct={water.percentage} risk={risk} />
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-navy-900/60 p-2"><div className="label">Level</div><div className="mono text-sm font-bold text-white">{water.heightCm.toFixed(0)} cm</div></div>
                <div className="rounded-lg bg-navy-900/60 p-2"><div className="label">Rain</div><div className="mono text-sm font-bold" style={{ color: rc.color }}>{rain.intensityMmH.toFixed(1)}</div></div>
                <div className="rounded-lg bg-navy-900/60 p-2"><div className="label">Flow</div><div className="mono text-sm font-bold text-white">{flow.speedMs.toFixed(2)} m/s</div></div>
              </div>
            </Card>
          </div>
          <Card title="Water Level Response" subtitle="Last 120 readings" icon={Waves}>
            <LiveChart data={series} dataKey="level" name="Water level" unit=" cm" color={risk.hex} height={230} domain={[0, RIVER.maxCapacityCm]}
              refLines={[{ y: WARN_CM, color: '#eab308', label: 'YELLOW 50%' }, { y: CRIT_CM, color: '#ef4444', label: 'RED 75%' }]} />
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2"><AutoSimulationCard /></div>
        <div className="space-y-4">
          <Card title="Water Surge Injection" subtitle="Instantly change the river level" icon={Waves}>
            <div className="grid grid-cols-2 gap-2">
              {[25, 50, 100].map((cm) => (
                <button key={cm} className="btn" onClick={() => actions.injectSurge(cm)}><ArrowUp size={15} /> +{cm} cm</button>
              ))}
              <button className="btn" onClick={() => actions.injectSurge(-50)}><ArrowDown size={15} /> −50 cm</button>
            </div>
          </Card>
          <Card title="Fault Injection" subtitle="Test how the system copes with failures" icon={Wrench}>
            <div className="label mb-2">Ultrasonic sensor</div>
            <Segmented size="sm" value={controls.sensorFault} onChange={actions.setSensorFault}
              options={[{ value: 'none', label: 'Healthy' }, { value: 'noisy', label: 'Noisy' }, { value: 'stuck', label: 'Stuck' }, { value: 'disconnected', label: 'Unplugged' }]} />
            <div className="label mb-2 mt-4 flex items-center gap-1.5"><Wifi size={12} /> Network link</div>
            <Segmented size="sm" value={controls.networkState} onChange={actions.setNetworkState}
              options={[{ value: 'online', label: 'Online' }, { value: 'degraded', label: 'Weak' }, { value: 'offline', label: 'Offline' }]} />
            <p className="mt-3 text-xs text-slate-400">
              Packets queued on the ESP32: <span className="mono font-semibold text-slate-200">{controls.queuedPackets}</span>. They upload automatically when the link recovers.
            </p>
          </Card>
        </div>
      </div>

      <Card title="Weather Scenarios (natural physics)" subtitle="Rain drives the river gradually; the level is not forced" icon={CloudRain}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Object.values(SCENARIOS).map((s) => {
            const active = controls.mode === 'scenario' && controls.scenarioId === s.id;
            return (
              <button key={s.id} onClick={() => actions.setScenario(s.id)}
                className={`rounded-xl border p-3 text-left transition hover:-translate-y-0.5 ${active ? 'border-sky-400/60 bg-sky-400/10 shadow-lg shadow-sky-500/10' : 'border-white/10 bg-navy-900/50 hover:border-white/25'}`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">{s.label}</span>
                  {active && <span className="h-2 w-2 rounded-full bg-sky-300 shadow-[0_0_8px_#38bdf8]" />}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{s.description}</p>
                <div className="mono mt-2 text-[11px] text-sky-300">target rain {s.targetRain} mm/h</div>
              </button>
            );
          })}
        </div>
      </Card>
      <p className="flex items-center gap-2 text-xs text-slate-500"><Gauge size={13} /> Thresholds: GREEN below {THRESHOLDS.warningFrom}% · YELLOW {THRESHOLDS.warningFrom}% to {THRESHOLDS.criticalAbove}% inclusive · RED above {THRESHOLDS.criticalAbove}%.</p>
    </div>
  );
}
