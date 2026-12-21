import { AlertOctagon, AlertTriangle, ShieldCheck } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { riskAlertText } from '../lib/alertMessages';

const Chip = ({ children }) => (
  <span className="mono rounded-md border border-white/15 bg-black/25 px-2 py-1 text-xs text-slate-100">{children}</span>
);

/** Flood-status banner. Slim when GREEN, prominent when YELLOW, emergency when RED. */
export default function FloodStatusBanner() {
  const { latest, risk, controls } = useMonitoring();
  if (!latest) return null;
  const { water, rain, flow } = latest;
  const sample = `Sampling every ${controls.monitoring.intervalSec} s`;
  const env = (
    <>
      <Chip>Level {water.percentage.toFixed(1)}% · {water.heightCm.toFixed(0)} cm</Chip>
      <Chip>Rain {rain.intensityMmH.toFixed(1)} mm/h</Chip>
      <Chip>Flow {flow.speedMs.toFixed(2)} m/s</Chip>
    </>
  );

  if (risk.id === 'critical') {
    return (
      <div role="alert" className="relative mb-5 overflow-hidden rounded-2xl border-2 border-red-500/80 bg-gradient-to-r from-red-950 via-red-900/80 to-red-950 p-5 shadow-[0_0_40px_rgba(239,68,68,0.35)]">
        <div className="absolute inset-0 animate-siren bg-red-500/10" />
        <div className="relative flex flex-wrap items-start gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-red-500 text-white shadow-lg shadow-red-500/40 animate-siren">
            <AlertOctagon size={30} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-red-500 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-white">Emergency</span>
              <h2 className="text-lg font-extrabold uppercase tracking-wide text-white sm:text-xl">RED - Critical flood condition</h2>
            </div>
            <p className="mt-1.5 text-sm font-semibold leading-relaxed text-red-50 sm:text-base">{riskAlertText(risk, water.percentage)}</p>
            <div className="mt-3 flex flex-wrap gap-2">{env}<Chip>{sample} (continuous)</Chip></div>
            <p className="mt-2 text-xs text-red-200">Emergency response (simulated): {risk.distribution}.</p>
          </div>
        </div>
      </div>
    );
  }

  if (risk.id === 'warning') {
    return (
      <div role="alert" className="mb-5 flex flex-wrap items-start gap-4 rounded-2xl border border-yellow-400/60 bg-gradient-to-r from-yellow-950/70 to-yellow-900/30 p-4 shadow-[0_0_24px_rgba(234,179,8,0.18)]">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-yellow-400/20 text-yellow-300"><AlertTriangle size={24} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-extrabold uppercase tracking-wide text-yellow-200">YELLOW - Flood warning</h2>
          <p className="mt-1 text-sm leading-relaxed text-yellow-50/90">{riskAlertText(risk, water.percentage)}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">{env}<Chip>{sample} (increased)</Chip></div>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] px-4 py-2.5">
      <ShieldCheck size={18} className="text-emerald-400" />
      <span className="text-sm font-bold uppercase tracking-wide text-emerald-300">GREEN - Normal</span>
      <span className="text-sm text-slate-300">Normal monitoring. No emergency alert.</span>
      <span className="ml-auto flex flex-wrap gap-2">{env}<Chip>{sample}</Chip></span>
    </div>
  );
}
