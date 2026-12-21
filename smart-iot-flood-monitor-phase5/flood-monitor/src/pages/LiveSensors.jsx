import { useEffect, useRef } from 'react';
import { BatteryMedium, CloudRain, Cpu, Radio, Ruler, Terminal, Thermometer, Waves, Wind, Braces } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { RIVER } from '../lib/constants';
import { fmtUptime } from '../lib/format';
import { batteryPercent, rainClass } from '../lib/weather';
import { UltrasonicSensor } from '../simulation/ultrasonicSensor';
import { CONNECTION_META } from '../components/layout/connectionMeta';
import Card from '../components/ui/Card';
import PageHeader from '../components/ui/PageHeader';
import StatusPill from '../components/ui/StatusPill';
import RiverGauge from '../components/charts/RiverGauge';

const Row = ({ k, v, unit, color }) => (
  <div className="flex items-baseline justify-between gap-3 border-b border-white/5 py-2 last:border-0">
    <span className="text-xs text-slate-400">{k}</span>
    <span className="mono text-sm font-semibold" style={{ color: color || '#f1f5f9' }}>{v}{unit && <span className="ml-1 text-xs font-normal text-slate-500">{unit}</span>}</span>
  </div>
);

const STATUS_COLOR = { OK: '#22c55e', NOISY: '#eab308', FLATLINE: '#f97316', FAULT: '#ef4444' };

function SignalBars({ rssi }) {
  const level = rssi > -60 ? 4 : rssi > -70 ? 3 : rssi > -80 ? 2 : rssi > -90 ? 1 : 0;
  return (
    <span className="inline-flex items-end gap-0.5">
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className="w-1 rounded-sm" style={{ height: 4 + i * 3, background: i <= level ? '#22c55e' : '#334155' }} />
      ))}
    </span>
  );
}

export default function LiveSensors() {
  const { latest, risk, serial, connection, controls } = useMonitoring();
  const term = useRef(null);
  useEffect(() => {
    if (term.current) term.current.scrollTop = term.current.scrollHeight;
  }, [serial]);
  if (!latest) return null;

  const { water, rain, flow, device } = latest;
  const c = UltrasonicSensor.speedOfSoundCmPerUs(device.airTempC);
  const rc = rainClass(rain.intensityMmH);
  const bat = batteryPercent(device.batteryV);
  const conn = CONNECTION_META[connection];
  const sColor = STATUS_COLOR[water.sensorStatus];
  const rawMin = Math.min(...(water.rawSamplesCm.length ? water.rawSamplesCm : [0]));
  const rawMax = Math.max(...(water.rawSamplesCm.length ? water.rawSamplesCm : [1]));
  const json = JSON.stringify({ topic: 'flood/rs01/telemetry', payload: { ...latest, water: { ...latest.water, rawSamplesCm: latest.water.rawSamplesCm } } }, null, 2);

  return (
    <div className="space-y-4">
      <PageHeader icon={Radio} title="Live Sensor Monitoring" description="Virtual sensors and the simulated ESP32 node, updating every second.">
        <StatusPill color={conn.color}>{conn.label}</StatusPill>
        <StatusPill color="#38bdf8">Packet #{latest.seq}</StatusPill>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card title="River Cross-Section" subtitle="Live view from the ultrasonic sensor" icon={Waves} className="xl:row-span-1">
          <RiverGauge heightCm={water.heightCm} distanceCm={water.distanceCm} risk={risk} className="mx-auto w-full max-w-[340px]" />
        </Card>

        <Card title="Ultrasonic Water-Level Sensor" subtitle="JSN-SR04T style · 5 pings per sample, median filtered" icon={Ruler}
          action={<StatusPill color={sColor} pulse={water.sensorStatus !== 'OK'}>{water.sensorStatus}</StatusPill>}>
          <div className="rounded-xl border border-sky-400/15 bg-sky-400/[0.05] p-3 text-[12px] leading-6 text-slate-300">
            <div className="label mb-1 text-sky-300">Live calculation</div>
            <div className="mono">① distance = echo × c ÷ 2</div>
            <div className="mono pl-5 text-slate-400">= {water.echoTimeUs} µs × {c.toFixed(5)} cm/µs ÷ 2 = <b className="text-white">{water.distanceCm.toFixed(1)} cm</b></div>
            <div className="mono">② height = {RIVER.sensorMountHeightCm} − {water.distanceCm.toFixed(1)} = <b className="text-white">{water.heightCm.toFixed(1)} cm</b></div>
            <div className="mono">③ level % = {water.heightCm.toFixed(1)} ÷ {RIVER.maxCapacityCm} × 100 = <b style={{ color: risk.hex }}>{water.percentage.toFixed(1)} %</b></div>
          </div>
          <div className="mt-3">
            <Row k="Sensor-to-surface distance" v={water.distanceCm.toFixed(1)} unit="cm" />
            <Row k="Current water height" v={water.heightCm.toFixed(1)} unit="cm" />
            <Row k="Water-level percentage" v={water.percentage.toFixed(1)} unit="%" color={risk.hex} />
            <Row k="Echo time (median)" v={water.echoTimeUs} unit="µs" />
            <Row k="Valid pings" v={`${water.validPings} / 5`} color={water.validPings < 5 ? '#f97316' : undefined} />
            <Row k="Speed of sound @ air temp" v={`${(c * 1e4).toFixed(1)} m/s @ ${device.airTempC.toFixed(1)}°C`} />
          </div>
          <div className="mt-3">
            <div className="label mb-2">Raw pings (cm)</div>
            <div className="flex flex-wrap gap-1.5">
              {water.rawSamplesCm.length === 0 && <span className="text-xs text-red-300">No valid echoes</span>}
              {water.rawSamplesCm.map((d, i) => {
                const spread = rawMax - rawMin || 1;
                const out = spread > 15 && (d === rawMin || d === rawMax);
                return <span key={i} className="mono rounded-md border px-2 py-1 text-xs" style={{ borderColor: out ? '#f9731666' : '#ffffff14', color: out ? '#fdba74' : '#cbd5e1' }}>{d.toFixed(1)}</span>;
              })}
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card title="Tipping-Bucket Rain Gauge" subtitle="0.2794 mm per tip" icon={CloudRain} action={<StatusPill color={rc.color}>{rc.label}</StatusPill>}>
            <Row k="Rainfall intensity" v={rain.intensityMmH.toFixed(1)} unit="mm/h" />
            <Row k="Bucket tips this cycle" v={rain.tips} />
            <Row k="Accumulated rainfall" v={rain.accumulatedMm.toFixed(2)} unit="mm" />
          </Card>
          <Card title="Water-Flow Sensor" subtitle={`Hall-effect paddle wheel · ${flow.pulsesPerM} pulses/m`} icon={Wind}>
            <Row k="Flow speed" v={flow.speedMs.toFixed(2)} unit="m/s" />
            <Row k="Pulse frequency" v={flow.pulseHz} unit="Hz" />
            <Row k={`Est. discharge (${RIVER.channelWidthM} m channel)`} v={flow.dischargeM3s.toFixed(1)} unit="m³/s" />
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card title="ESP32 Node" subtitle={`${latest.deviceId} · firmware v1.0.0-sim`} icon={Cpu}
          action={<StatusPill color={conn.color}>{conn.label}</StatusPill>}>
          <Row k="Uptime" v={fmtUptime(device.uptimeS)} />
          <div className="flex items-center justify-between border-b border-white/5 py-2">
            <span className="text-xs text-slate-400">Wi-Fi RSSI</span>
            <span className="flex items-center gap-2"><SignalBars rssi={device.rssi} /><span className="mono text-sm font-semibold">{device.rssi}<span className="ml-1 text-xs font-normal text-slate-500">dBm</span></span></span>
          </div>
          <div className="flex items-center justify-between border-b border-white/5 py-2">
            <span className="flex items-center gap-1.5 text-xs text-slate-400"><BatteryMedium size={14} /> Battery</span>
            <span className="mono text-sm font-semibold">{device.batteryV.toFixed(2)}<span className="ml-1 text-xs font-normal text-slate-500">V · {bat}%</span></span>
          </div>
          <Row k="CPU temperature" v={device.cpuTempC.toFixed(1)} unit="°C" />
          <Row k="Free heap" v={device.freeHeapKb} unit="KB" />
          <Row k="Packets queued in RAM" v={controls.queuedPackets} color={controls.queuedPackets ? '#f97316' : undefined} />
          <Row k="MQTT topic" v="flood/rs01/telemetry" />
        </Card>

        <Card title="Serial Monitor" subtitle="Simulated ESP32 firmware log" icon={Terminal} className="xl:col-span-1">
          <div ref={term} className="mono h-72 overflow-y-auto rounded-lg border border-white/5 bg-black/50 p-3 text-[11px] leading-5 text-emerald-300/90">
            {serial.length === 0 && <span className="text-slate-500">Waiting for data...</span>}
            {serial.map((l, i) => (
              <div key={i} className={l.includes('ERROR') || l.includes('FAILED') ? 'text-red-300' : l.includes('[MQTT]') ? 'text-sky-300' : ''}>{l}</div>
            ))}
          </div>
        </Card>

        <Card title="Telemetry Packet (JSON)" subtitle="What the node publishes each cycle" icon={Braces}>
          <pre className="mono h-72 overflow-auto rounded-lg border border-white/5 bg-black/50 p-3 text-[11px] leading-5 text-sky-200/90">{json}</pre>
        </Card>
      </div>

      <p className="flex items-center gap-2 text-xs text-slate-500"><Thermometer size={13} /> All values above are generated by the software simulation, no physical hardware is used.</p>
    </div>
  );
}
