import { useState } from 'react';
import { Check, SlidersHorizontal, Undo2 } from 'lucide-react';
import { useMonitoring } from '../../context/MonitoringContext';
import { RIVER, THRESHOLDS, getRiskLevel } from '../../lib/constants';
import Card from '../ui/Card';
import SliderField from '../ui/SliderField';
import StatusPill from '../ui/StatusPill';

const TRACK = `linear-gradient(90deg,#22c55e 0 ${THRESHOLDS.warningFrom}%,#eab308 ${THRESHOLDS.warningFrom}% ${THRESHOLDS.criticalAbove}%,#ef4444 ${THRESHOLDS.criticalAbove}% 100%)`;

/**
 * Sliders start at the live readings. Moving one creates a draft; the draft is
 * sent to the simulation only when "Apply manual readings" is pressed.
 */
export default function ManualReadingsPanel() {
  const { latest, actions } = useMonitoring();
  const [draft, setDraft] = useState(null);
  const live = { levelPct: latest.water.percentage, rainMmH: Math.round(latest.rain.intensityMmH * 10) / 10, flowMs: latest.flow.speedMs };
  const shown = draft ?? live;
  const set = (key) => (v) => setDraft({ ...shown, [key]: v });
  const level = getRiskLevel(shown.levelPct);

  const apply = () => {
    actions.applyReadings(shown);
    setDraft(null);
  };

  return (
    <Card title="Manual Readings" subtitle="Set the river, then apply" icon={SlidersHorizontal}
      action={<StatusPill color={level.hex}>{draft ? 'Would be ' : ''}{level.colorName}</StatusPill>}>
      <div className="space-y-5">
        <SliderField label="Water level" value={shown.levelPct} min={0} max={100} step={1} unit="%" track={TRACK} onChange={set('levelPct')}
          hint={<><b className="mono text-slate-200">{shown.levelPct.toFixed(1)}%</b> = <b className="mono text-slate-200">{((shown.levelPct / 100) * RIVER.maxCapacityCm).toFixed(0)} cm</b> of {RIVER.maxCapacityCm} cm capacity</>} />
        <SliderField label="Rainfall intensity" value={shown.rainMmH} min={0} max={150} step={1} unit="mm/h" onChange={set('rainMmH')} />
        <SliderField label="Water-flow speed" value={shown.flowMs} min={0} max={6} step={0.1} unit="m/s" onChange={set('flowMs')} />
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button className="btn btn-primary flex-1" onClick={apply}><Check size={16} /> Apply manual readings</button>
        <button className="btn" onClick={() => setDraft(null)} disabled={!draft}><Undo2 size={16} /> Discard</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">Applied readings are held exactly until you start the simulation, pick a scenario or reset.</p>
    </Card>
  );
}
