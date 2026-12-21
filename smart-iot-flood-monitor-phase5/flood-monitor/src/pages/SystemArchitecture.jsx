import { Bell, Cloud, Cpu, Database, Layers, Network, Radio, Smartphone, Wifi } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { RISK_LEVELS } from '../lib/constants';
import { CONNECTION_META } from '../components/layout/connectionMeta';
import Card from '../components/ui/Card';
import PageHeader from '../components/ui/PageHeader';
import StatusPill from '../components/ui/StatusPill';
import { cloudMeta } from '../components/cloud/cloudMeta';

function Layer({ n, title, icon: Icon, color, status, children }) {
  return (
    <div className="card card-pad relative overflow-hidden">
      <div className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: `${color}22`, color }}><Icon size={20} /></span>
        <div className="flex-1">
          <div className="label">Layer {n}</div>
          <div className="text-sm font-bold text-white">{title}</div>
        </div>
        {status}
      </div>
      <div className="mt-3 space-y-1.5 text-xs text-slate-300">{children}</div>
    </div>
  );
}

const Line = ({ k, v }) => (
  <div className="flex justify-between gap-3 border-b border-white/5 py-1 last:border-0">
    <span className="text-slate-400">{k}</span><span className="mono text-right text-slate-100">{v}</span>
  </div>
);

export default function SystemArchitecture() {
  const { latest, risk, connection, controls, alerts, history, cloud, readings } = useMonitoring();
  const inCloud = cloud.configured && cloud.mode === 'cloud';
  const cm = cloudMeta(cloud);
  if (!latest) return null;
  const conn = CONNECTION_META[connection];
  const flowing = connection === 'online' || connection === 'degraded';

  const steps = [
    { icon: Radio, title: '1. Sensing', text: 'Ultrasonic echo reflects off the water surface.', live: `${latest.water.echoTimeUs} µs → ${latest.water.heightCm.toFixed(0)} cm` },
    { icon: Cpu, title: '2. Processing', text: 'ESP32 takes the median of 5 pings and builds the packet.', live: `seq ${latest.seq} · ${latest.water.validPings}/5 valid` },
    { icon: Cloud, title: '3. Cloud Sync', text: 'MQTT-style publish to the telemetry service.', live: controls.queuedPackets ? `${controls.queuedPackets} queued` : 'delivered' },
    { icon: Bell, title: '4. Alert Dispatch', text: 'Rules compare the level with the risk matrix.', live: `${risk.colorName} · ${risk.label}` },
  ];

  return (
    <div className="space-y-4">
      <PageHeader icon={Network} title="System Architecture" description="The four-layer IoT framework, with live values from the running simulation." />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Layer n={1} title="Sensing Layer" icon={Radio} color="#38bdf8" status={<StatusPill color={flowing ? '#22c55e' : '#ef4444'}>{flowing ? 'Active' : 'No data'}</StatusPill>}>
          <Line k="Ultrasonic" v={`${latest.water.heightCm.toFixed(1)} cm`} />
          <Line k="Rain gauge" v={`${latest.rain.intensityMmH.toFixed(1)} mm/h`} />
          <Line k="Flow sensor" v={`${latest.flow.speedMs.toFixed(2)} m/s`} />
          <Line k="Microcontroller" v="ESP32 (simulated)" />
        </Layer>
        <Layer n={2} title="Network Layer" icon={Wifi} color="#a78bfa" status={<StatusPill color={conn.color}>{conn.label}</StatusPill>}>
          <Line k="Transport" v="Wi-Fi → MQTT/HTTP (sim)" />
          <Line k="RSSI" v={`${latest.device.rssi} dBm`} />
          <Line k="Queued on node" v={controls.queuedPackets} />
          <Line k="Topic" v="flood/rs01/telemetry" />
        </Layer>
        <Layer n={3} title="Cloud Layer" icon={Database} color="#22c55e" status={<StatusPill color={cm.color}>{inCloud ? `Firestore ${cm.label}` : 'Local'}</StatusPill>}>
          <Line k="Readings stored" v={readings.length} />
          <Line k="Detection rules" v="Level + 4 advisories" />
          <Line k="Alerts logged" v={alerts.length} />
          <Line k="Backend" v={inCloud ? 'Firebase Firestore' : 'In-browser service'} />
          <Line k="Persistence" v={inCloud ? 'Firestore (cloud)' : 'localStorage'} />
        </Layer>
        <Layer n={4} title="Application Layer" icon={Smartphone} color="#f97316" status={<StatusPill color="#22c55e">Dashboard</StatusPill>}>
          <Line k="Web dashboard" v="Running" />
          <Line k="Risk level" v={risk.label} />
          <Line k="SMS / sirens / push" v="Planned" />
          <Line k="Firebase" v={cm.key === 'local' ? 'Not configured' : cm.label} />
        </Layer>
      </div>

      <Card title="Working Principle & Data Flow" subtitle="One telemetry cycle, once per second" icon={Layers}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
          {steps.map((s, i) => (
            <div key={s.title} className="relative">
              <div className="h-full rounded-xl border border-white/10 bg-navy-900/60 p-4">
                <div className="flex items-center gap-2 text-sky-300"><s.icon size={18} /><span className="text-sm font-bold text-white">{s.title}</span></div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">{s.text}</p>
                <div className="mono mt-3 rounded-md bg-sky-400/10 px-2 py-1.5 text-[11px] text-sky-200">{s.live}</div>
              </div>
              {i < steps.length - 1 && (
                <svg className="pointer-events-none absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 lg:block" width="24" height="12" viewBox="0 0 24 12">
                  <line x1="0" y1="6" x2="18" y2="6" stroke={flowing ? '#38bdf8' : '#475569'} strokeWidth="2" strokeDasharray="4 4" className={flowing ? 'animate-flow' : ''} />
                  <polygon points="18,1 24,6 18,11" fill={flowing ? '#38bdf8' : '#475569'} />
                </svg>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card title="Risk Levels & Warning Matrix" subtitle="The row matching the live reading is highlighted" icon={Layers} bodyClass="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="label border-b border-white/[0.07]">
                <th className="px-5 py-3">Status level</th><th className="px-5 py-3">Water threshold</th><th className="px-5 py-3">System action</th><th className="px-5 py-3">Alert distribution</th>
              </tr>
            </thead>
            <tbody>
              {RISK_LEVELS.map((l) => {
                const active = l.id === risk.id;
                return (
                  <tr key={l.id} className="border-b border-white/5 transition" style={active ? { background: `${l.hex}14` } : undefined}>
                    <td className="px-5 py-3"><StatusPill color={l.hex} pulse={active}>{l.colorName} ({l.label})</StatusPill></td>
                    <td className="mono px-5 py-3 text-slate-300">{l.range}</td>
                    <td className="px-5 py-3 text-slate-300">{l.systemAction}</td>
                    <td className="px-5 py-3 text-slate-300">{l.distribution}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Software Architecture" subtitle="Modular and ready for Firebase" icon={Database}>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            ['simulation/', 'Virtual hardware: ultrasonic sensor, rain gauge, flow sensor, river physics, ESP32 firmware logic.'],
            ['services/', 'Telemetry service contract (packets, serial, state, controls) and alert storage. The only layer to replace when Firebase is added.'],
            ['context/ + pages/', 'React state and the UI. Pages only talk to the telemetry contract, never to the simulation directly.'],
          ].map(([t, d]) => (
            <div key={t} className="rounded-xl border border-white/10 bg-navy-900/60 p-4">
              <div className="mono text-sm font-semibold text-sky-300">{t}</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{d}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
