import { SCENARIOS } from '../simulation/environment';
import { PRESETS } from '../simulation/presets';

/** Simulation status stored with each reading: { mode: 'scenario'|'auto'|'hold', scn: label }. */
export function simStatus(controls) {
  if (controls.mode === 'auto') return { mode: 'auto', scn: controls.sequence?.stageLabel ?? 'Automatic event' };
  if (controls.mode === 'hold') return { mode: 'hold', scn: PRESETS[controls.preset]?.label ?? 'Manual readings' };
  return { mode: 'scenario', scn: SCENARIOS[controls.scenarioId]?.label ?? 'Normal Conditions' };
}
