import { Pause, Play, PlayCircle, RotateCcw } from 'lucide-react';
import { useMonitoring } from '../../context/MonitoringContext';
import { SCENARIOS } from '../../simulation/environment';
import { PRESETS } from '../../simulation/presets';
import Card from '../ui/Card';
import StatusPill from '../ui/StatusPill';

export function modeLabel(controls) {
  if (controls.mode === 'auto') return `Automatic · ${controls.sequence.stageLabel}`;
  if (controls.mode === 'hold') return controls.preset && PRESETS[controls.preset] ? `Held · ${PRESETS[controls.preset].label}` : 'Held · Manual readings';
  return `Natural · ${SCENARIOS[controls.scenarioId].label}`;
}

/** Start / Pause / Resume / Reset plus the current simulation state. */
export default function SimulationControlBar() {
  const { controls, actions } = useMonitoring();
  const autoRunning = controls.mode === 'auto' && !controls.paused;
  return (
    <Card title="Simulation Controls" subtitle={modeLabel(controls)} icon={PlayCircle}
      action={<StatusPill color={controls.paused ? '#38bdf8' : '#22c55e'}>{controls.paused ? 'Paused' : 'Running'}</StatusPill>}>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-primary" onClick={() => actions.startAuto()} disabled={autoRunning}>
          <PlayCircle size={16} /> Start simulation
        </button>
        <button className="btn" onClick={actions.resetSimulation}>
          <RotateCcw size={16} /> Reset simulation
        </button>
        <button className="btn" onClick={actions.pause} disabled={controls.paused}>
          <Pause size={16} /> Pause simulation
        </button>
        <button className="btn" onClick={actions.resume} disabled={!controls.paused}>
          <Play size={16} /> Resume simulation
        </button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-400">
        <b className="text-slate-300">Start</b> runs the automatic flood event from the current river state. <b className="text-slate-300">Pause / Resume</b> freezes
        and continues time. <b className="text-slate-300">Reset</b> returns everything to normal conditions.
      </p>
    </Card>
  );
}
