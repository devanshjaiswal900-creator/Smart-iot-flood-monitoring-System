import { CheckCircle2, CloudLightning, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useMonitoring } from '../../context/MonitoringContext';
import { PRESETS } from '../../simulation/presets';
import { getRiskLevel } from '../../lib/constants';
import Card from '../ui/Card';

const ICONS = { normal: ShieldCheck, warning: AlertTriangle, critical: CloudLightning };

/** Three prominent one-click scenarios. Each applies its readings immediately. */
export default function QuickScenarios() {
  const { controls, actions } = useMonitoring();
  return (
    <Card title="Quick Simulation Scenarios" subtitle="One click updates dashboard, sensors, ESP32, risk level, graphs and alerts" icon={CloudLightning}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {Object.values(PRESETS).map((p) => {
          const level = getRiskLevel(p.levelPct);
          const Icon = ICONS[p.id];
          const active = controls.mode === 'hold' && controls.preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => actions.applyPreset(p.id)}
              className="group relative overflow-hidden rounded-2xl border-2 p-4 text-left transition hover:-translate-y-0.5 active:scale-[0.99]"
              style={{
                borderColor: active ? level.hex : `${level.hex}55`,
                background: `linear-gradient(135deg, ${level.hex}${active ? '30' : '14'}, transparent 70%)`,
                boxShadow: active ? `0 0 28px ${level.hex}40` : undefined,
              }}
            >
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-xl" style={{ background: `${level.hex}25`, color: level.hex }}><Icon size={24} /></span>
                <div className="flex-1">
                  <div className="text-base font-extrabold uppercase tracking-wide text-white">{p.label}</div>
                  <div className="text-xs font-bold tracking-widest" style={{ color: level.hex }}>{level.colorName} - {level.label.toUpperCase()}</div>
                </div>
                {active && <CheckCircle2 size={20} style={{ color: level.hex }} />}
              </div>
              <p className="mt-2 text-xs text-slate-400">{p.description}</p>
              <div className="mono mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-black/25 py-1.5"><div className="text-[10px] uppercase text-slate-500">Level</div><div className="font-bold text-white">{p.levelPct}%</div></div>
                <div className="rounded-lg bg-black/25 py-1.5"><div className="text-[10px] uppercase text-slate-500">Rain</div><div className="font-bold text-white">{p.rainMmH}</div></div>
                <div className="rounded-lg bg-black/25 py-1.5"><div className="text-[10px] uppercase text-slate-500">Flow</div><div className="font-bold text-white">{p.flowMs} m/s</div></div>
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
