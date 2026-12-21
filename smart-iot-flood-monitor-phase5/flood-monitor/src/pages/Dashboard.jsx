import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Activity, BellRing, Cloud, CloudRain, Cpu, Gauge, Radio, Ruler, ShieldCheck, Waves, Wifi, WifiOff, Wind } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { RIVER, SEVERITY } from '../lib/constants';
import { toSeries } from '../lib/series';
import { fmtAgo } from '../lib/format';
import { rainClass } from '../lib/weather';
import { CONNECTION_META } from '../components/layout/connectionMeta';
import Card from '../components/ui/Card';
import StatCard from '../components/ui/StatCard';
import StatusPill from '../components/ui/StatusPill';
import LiveChart from '../components/charts/LiveChart';
import RiskGauge from '../components/charts/RiskGauge';
import AlertItem from '../components/AlertItem';
import { cloudMeta } from '../components/cloud/cloudMeta';

export default function Dashboard() {
  const { latest, readings, risk, connection, activeAlerts, topSeverity, alerts, now, actions, controls, cloud } = useMonitoring();
  const cm = cloudMeta(cloud);
  const series = useMemo(() => toSeries(readings, 90), [readings]);
  if (!latest) return null;

  const { water, rain, flow, device } = latest;
  const rc = rainClass(rain.intensityMmH);
  const conn = CONNECTION_META[connection];
  const alertColor = activeAlerts.length ? SEVERITY[topSeverity].hex : '#22c55e';
  const live = connection === 'online' || connection === 'degraded';
  const recent = alerts.slice(0, 5);

  const sensors = [
    { name: 'Ultrasonic water-level', icon: Ruler, ok: live && water.sensorStatus === 'OK', state: !live ? 'NO DATA' : water.sensorStatus, warn: live && water.sensorStatus !== 'OK' },
    { name: 'Tipping-bucket rain gauge', icon: CloudRain, ok: live, state: live ? 'ONLINE' : 'NO DATA' },
    { name: 'Water-flow sensor', icon: Wind, ok: live, state: live ? 'ONLINE' : 'NO DATA' },
    { name: 'ESP32 microcontroller', icon: Cpu, ok: live, state: live ? 'ONLINE' : 'OFFLINE' },
  ];

  return (
    <div className="space-y-4">
      {/* overview cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Current Water Level" value={water.heightCm.toFixed(1)} unit="cm" icon={Waves} color={risk.hex} delay={0}
          sub={<>
            <div className="mb-1.5 flex justify-between"><span>{water.percentage.toFixed(1)}% of {RIVER.maxCapacityCm} cm capacity</span><span className="mono">d = {water.distanceCm.toFixed(0)} cm</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${water.percentage}%`, background: risk.hex }} />
            </div>
          </>} />
        <StatCard label="Rainfall Intensity" value={rain.intensityMmH.toFixed(1)} unit="mm/h" icon={CloudRain} color="#38bdf8" delay={60}
          sub={<span className="flex items-center gap-2"><StatusPill color={rc.color}>{rc.label}</StatusPill> total {rain.accumulatedMm.toFixed(1)} mm</span>} />
        <StatCard label="Water-Flow Speed" value={flow.speedMs.toFixed(2)} unit="m/s" icon={Wind} color="#a78bfa" delay={120}
          sub={<>Est. discharge <span className="mono text-slate-200">{flow.dischargeM3s.toFixed(1)} m³/s</span> · {flow.pulseHz} Hz</>} />
        <StatCard label="Current Flood Risk" value={risk.colorName} icon={Gauge} color={risk.hex} delay={180}
          sub={<>{risk.label} · monitoring every {controls.monitoring.intervalSec} s</>} />
        <StatCard label="Active Alerts" value={activeAlerts.length} icon={BellRing} color={alertColor} delay={240}
          sub={activeAlerts.length ? <>Highest severity: <b style={{ color: alertColor }}>{SEVERITY[topSeverity].label}</b> · <Link to="/alerts" className="text-sky-300 hover:underline">view all</Link></> : 'No active alerts. All systems normal.'} />
        <StatCard label="System Connection" value={conn.label} icon={live ? Wifi : WifiOff} color={conn.color} delay={300}
          sub={<>{conn.detail} · RSSI <span className="mono">{device.rssi} dBm</span> · last packet {fmtAgo(now - latest.ts)}</>} />
      </div>

      {/* water level + risk */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Water-Level Monitoring" subtitle="Last 90 readings · ultrasonic sensor" icon={Waves}
          action={<StatusPill color={risk.hex}>{water.heightCm.toFixed(0)} cm</StatusPill>}>
          <LiveChart data={series} dataKey="level" name="Water level" unit=" cm" color={risk.hex} domain={[0, RIVER.maxCapacityCm]} height={280}
            refLines={[
              { y: 250, color: '#eab308', label: 'YELLOW 50%' },
              { y: 375, color: '#ef4444', label: 'RED 75%' },
            ]} />
        </Card>
        <Card title="Flood-Risk Indicator" subtitle="Based on water-level percentage" icon={ShieldCheck}>
          <RiskGauge pct={water.percentage} risk={risk} />
        </Card>
      </div>

      {/* rain + flow */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Rainfall Monitoring" subtitle="Intensity, mm/h" icon={CloudRain} action={<StatusPill color={rc.color}>{rc.label}</StatusPill>}>
          <LiveChart type="bar" data={series} dataKey="rain" name="Rainfall" unit=" mm/h" color="#38bdf8" height={220} domain={[0, (max) => Math.max(20, Math.ceil(max / 10) * 10)]} />
        </Card>
        <Card title="Water-Flow Monitoring" subtitle="Flow speed, m/s" icon={Wind} action={<StatusPill color="#a78bfa">{flow.speedMs.toFixed(2)} m/s</StatusPill>}>
          <LiveChart data={series} dataKey="flow" name="Flow speed" unit=" m/s" color="#a78bfa" height={220} digits={2} domain={[0, 5]} />
        </Card>
      </div>

      {/* alerts + connectivity */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Recent Alerts" subtitle="Newest first" icon={BellRing}
          action={<Link to="/alerts" className="btn !py-1.5 text-xs">Alert history</Link>}>
          {recent.length === 0 ? (
            <div className="grid place-items-center gap-2 py-10 text-center text-sm text-slate-400">
              <ShieldCheck className="text-emerald-400" size={28} />
              No alerts yet. Start a scenario on the <Link to="/simulation" className="text-sky-300 hover:underline">Flood Simulation</Link> page to see warnings appear.
            </div>
          ) : (
            <div className="space-y-2">{recent.map((a) => <AlertItem key={a.id} alert={a} onAck={actions.acknowledgeAlert} />)}</div>
          )}
        </Card>
        <Card title="Sensor Connectivity" subtitle={`${RIVER.stationName} · ${latest.deviceId}`} icon={Radio}>
          <ul className="space-y-2">
            {sensors.map(({ name, icon: Icon, ok, state, warn }) => {
              const color = ok ? '#22c55e' : warn ? '#f97316' : '#ef4444';
              return (
                <li key={name} className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-navy-900/50 px-3 py-2.5">
                  <Icon size={16} className="text-slate-400" />
                  <span className="flex-1 text-sm text-slate-200">{name}</span>
                  <StatusPill color={color}>{state}</StatusPill>
                </li>
              );
            })}
          </ul>
          <div className="mt-2 flex items-center gap-3 rounded-lg border border-white/[0.06] bg-navy-900/50 px-3 py-2.5" data-testid="dash-cloud-row">
            <Cloud size={16} className="text-slate-400" />
            <span className="flex-1 text-sm text-slate-200">Firebase Firestore</span>
            <StatusPill color={cm.color}>{cm.key === 'local' ? 'LOCAL ONLY' : cm.label.toUpperCase()}</StatusPill>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5"><Activity size={13} /> Packet #{latest.seq}</span>
            <Link to="/sensors" className="text-sky-300 hover:underline">Open live sensors</Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
