import { CheckCircle2, Circle, CloudRain, Loader2, Repeat } from 'lucide-react';
import { useMonitoring } from '../../context/MonitoringContext';
import { AUTO_STAGES } from '../../simulation/autoSequence';
import Card from '../ui/Card';
import Segmented from '../ui/Segmented';
import { SIM } from '../../lib/constants';

/** Shows the automatic flood event: rain builds, flood peaks, water recovers. */
export default function AutoSimulationCard() {
  const { controls, actions } = useMonitoring();
  const { sequence } = controls;
  const finished = !sequence.active && sequence.progress >= 1;
  return (
    <Card title="Automatic Flood Event" subtitle="Gradual rise, changing rainfall, increasing flow, then recovery" icon={CloudRain}
      action={<Segmented size="sm" value={controls.speed} onChange={actions.setSpeed} options={SIM.speeds.map((s) => ({ value: s, label: `${s}×` }))} />}>
      <ol className="space-y-2">
        {AUTO_STAGES.map((st, i) => {
          const current = sequence.active && i === sequence.stageIndex;
          const done = sequence.active ? i < sequence.stageIndex : finished;
          return (
            <li key={st.id} className={`rounded-xl border px-3 py-2.5 transition ${current ? 'border-sky-400/50 bg-sky-400/10' : 'border-white/[0.06] bg-navy-900/40'}`}>
              <div className="flex items-center gap-3">
                {done ? <CheckCircle2 size={16} className="text-emerald-400" /> : current ? <Loader2 size={16} className="animate-spin text-sky-300" /> : <Circle size={16} className="text-slate-600" />}
                <span className={`text-sm font-semibold ${current ? 'text-white' : done ? 'text-slate-300' : 'text-slate-400'}`}>{i + 1}. {st.label}</span>
                <span className="mono ml-auto text-[11px] text-slate-500">{st.targetRain} mm/h</span>
              </div>
              {current && (
                <>
                  <p className="mt-1 pl-7 text-xs text-slate-400">{st.description}</p>
                  <div className="ml-7 mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-sky-400 transition-all duration-700" style={{ width: `${Math.round(sequence.progress * 100)}%` }} />
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ol>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={sequence.loop} onChange={(e) => actions.setLoop(e.target.checked)} />
          <Repeat size={14} /> Repeat the event
        </label>
        <button className="btn btn-primary" onClick={() => actions.startAuto()} disabled={controls.mode === 'auto' && !controls.paused}>
          Start automatic event
        </button>
      </div>
    </Card>
  );
}
