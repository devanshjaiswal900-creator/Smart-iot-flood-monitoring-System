import { AlertTriangle, Info, Lightbulb, Rocket, ShieldCheck, Wrench, Zap } from 'lucide-react';
import { APP } from '../lib/constants';
import Card from '../components/ui/Card';
import PageHeader from '../components/ui/PageHeader';

const List = ({ items }) => (
  <ul className="space-y-2.5">
    {items.map(([t, d]) => (
      <li key={t} className="text-sm leading-relaxed text-slate-300">
        <span className="font-semibold text-white">{t}</span> {d && <span className="text-slate-400">– {d}</span>}
      </li>
    ))}
  </ul>
);

const MAPPING = [
  ['JSN-SR04T ultrasonic sensor', 'simulation/ultrasonicSensor.js', 'Echo time with noise, spikes and faults'],
  ['Tipping-bucket rain gauge', 'simulation/rainGauge.js', '0.2794 mm per tip counter'],
  ['Hall-effect flow sensor', 'simulation/flowSensor.js', 'Pulse frequency to flow speed'],
  ['ESP32 firmware', 'simulation/esp32Node.js', 'Median filter, diagnostics, JSON packet, store-and-forward'],
  ['The river and weather', 'simulation/environment.js', 'Rain-driven water balance model'],
  ['MQTT / cloud / Firebase', 'services/telemetryService.js', 'Same contract a real backend would implement'],
];

export default function About() {
  return (
    <div className="space-y-4">
      <PageHeader icon={Info} title="About Project" description={APP.subtitle}>
        <span className="mono rounded-full border border-white/10 px-3 py-1 text-xs text-slate-400">v{APP.version}</span>
      </PageHeader>

      <Card title="Overview" icon={Lightbulb}>
        <p className="max-w-4xl text-sm leading-relaxed text-slate-300">
          Flooding is one of the most frequent and destructive natural hazards. This project demonstrates a next-generation hydrological
          monitoring platform: low-cost sensor nodes measure water level, rainfall and flow speed, an ESP32 processes the signals, and a
          cloud dashboard turns them into real-time risk levels and early warnings. A few hours of reliable notice can reduce casualty
          rates by up to 80%. In this build, all hardware is simulated in JavaScript so the complete system can run on a laptop.
        </p>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title="Problem" icon={AlertTriangle}>
          <List items={[
            ['Manual gauging', 'is dangerous and error-prone in storms.'],
            ['High latency', 'delays emergency announcements.'],
            ['Limited coverage', 'misses localised flash floods in remote streams.'],
          ]} />
        </Card>
        <Card title="Proposed Solution" icon={ShieldCheck}>
          <List items={[
            ['24/7 automation', 'continuous non-contact water and rain measurement.'],
            ['Wireless telemetry', 'low-power links to the cloud.'],
            ['Automated alerts', 'triggered the moment a threshold is crossed.'],
          ]} />
        </Card>
        <Card title="Key Benefits" icon={Zap}>
          <List items={[
            ['Real-time alerts', 'with second-level updates.'],
            ['Low cost and scalable', 'affordable microcontrollers and modular sensors.'],
            ['Off-grid ready', 'solar plus battery backup in real deployments.'],
          ]} />
        </Card>
        <Card title="Limitations" icon={Wrench}>
          <List items={[
            ['Network coverage', 'remote headwaters may lack connectivity.'],
            ['Environmental fouling', 'debris and turbulence distort readings.'],
            ['Vandalism and power', 'nodes need rugged enclosures and battery care.'],
          ]} />
        </Card>
        <Card title="Future Scope" icon={Rocket}>
          <List items={[
            ['AI / ML forecasting', 'predict flood arrival hours ahead.'],
            ['Satellite backhaul', 'LEO links for remote sites.'],
            ['Smart-city integration', 'floodgates and traffic rerouting.'],
          ]} />
        </Card>
        <Card title="Technology Stack" icon={Wrench}>
          <div className="flex flex-wrap gap-2">
            {['React', 'Vite', 'JavaScript', 'Tailwind CSS', 'Recharts', 'Lucide React', 'React Router', 'Firebase Firestore'].map((t) => (
              <span key={t} className="rounded-full border border-sky-400/25 bg-sky-400/10 px-3 py-1 text-xs font-medium text-sky-200">{t}</span>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-400">Firebase (Firestore and Authentication) is optional and used when you add your .env values. Real mobile push notifications are not part of this version.</p>
        </Card>
      </div>

      <Card title="How the Simulation Replaces Hardware" subtitle="Each real component has a software twin" icon={Wrench} bodyClass="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead><tr className="label border-b border-white/[0.07]"><th className="px-5 py-3">Real component</th><th className="px-5 py-3">Simulated in</th><th className="px-5 py-3">What it does</th></tr></thead>
            <tbody>
              {MAPPING.map(([a, b, c]) => (
                <tr key={a} className="border-b border-white/5">
                  <td className="px-5 py-3 text-slate-200">{a}</td>
                  <td className="mono px-5 py-3 text-xs text-sky-300">{b}</td>
                  <td className="px-5 py-3 text-slate-400">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
