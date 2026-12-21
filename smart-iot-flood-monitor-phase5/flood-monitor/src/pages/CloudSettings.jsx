import { useState } from 'react';
import { Cloud, Database, HardDrive, LogOut, RefreshCw, ShieldCheck, Upload, Zap } from 'lucide-react';
import { useMonitoring } from '../context/MonitoringContext';
import { getFirebaseConfig, readViteEnv } from '../firebase/config';
import { fmtTime } from '../lib/format';
import Card from '../components/ui/Card';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import PageHeader from '../components/ui/PageHeader';
import Segmented from '../components/ui/Segmented';
import StatusPill from '../components/ui/StatusPill';
import { cloudMeta } from '../components/cloud/cloudMeta';

const Row = ({ k, children }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-white/5 py-2 last:border-0">
    <span className="text-xs text-slate-400">{k}</span>
    <span className="mono text-right text-sm text-slate-100">{children}</span>
  </div>
);

export default function CloudSettings() {
  const { cloud, cloudApi, prefs, actions, readings, alerts, notifications } = useMonitoring();
  const [test, setTest] = useState(null);
  const [testing, setTesting] = useState(false);
  const [upload, setUpload] = useState(null);
  const [confirmUpload, setConfirmUpload] = useState(false);
  const cfg = getFirebaseConfig(readViteEnv());
  const m = cloudMeta(cloud);
  const inCloud = cloud.configured && cloud.mode === 'cloud';
  const writesPerDay = Math.round(86400 / prefs.storageIntervalSec);

  const runTest = async () => {
    setTesting(true);
    setTest(await cloudApi.testConnection());
    setTesting(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader icon={Cloud} title="Cloud & Settings" description="Firebase Firestore connection, storage settings and data location.">
        <StatusPill color={m.color}>{m.key === 'local' ? 'Local mode' : `Cloud: ${m.label}`}</StatusPill>
      </PageHeader>

      {!cfg.configured && cloud.mode !== 'cloud' && (
        <Card title="Firebase is not configured" subtitle="The app is running in local mode" icon={HardDrive}>
          <p className="text-sm leading-relaxed text-slate-300">
            Data is stored in this browser only. To use Firestore, create a Firebase project and put its values in a <span className="mono">.env</span> file
            (missing: <span className="mono text-yellow-200">{cfg.missing.join(', ')}</span>), then restart <span className="mono">npm run dev</span>.
            The full beginner guide is in <span className="mono">FIREBASE_SETUP.md</span>.
          </p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Connection" subtitle={cloud.detail} icon={Cloud}
          action={inCloud && <button className="btn !py-1.5 text-xs" onClick={() => cloudApi.retry()}><RefreshCw size={14} /> Retry</button>}>
          <Row k="State">{m.label}</Row>
          <Row k="Data source">{inCloud ? 'Firebase Firestore (cloud)' : 'Browser storage (local)'}</Row>
          <Row k="Project">{cfg.configured ? cfg.config.projectId : '-'}</Row>
          <Row k="Sign-in">{cloud.authState === 'signed-in' ? (cloud.user?.anonymous ? 'Anonymous' : cloud.user?.email) : cloud.authState}</Row>
          <Row k="Last verified by server">{cloud.verifiedAt ? fmtTime(cloud.verifiedAt) : '-'}</Row>
          <Row k="Last write confirmed">{cloud.lastSyncAt ? fmtTime(cloud.lastSyncAt) : '-'}</Row>
          <Row k="Waiting to sync">{cloud.pending}</Row>
          {cloud.error && <p className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-200"><b>{cloud.error.title}.</b> {cloud.error.hint}</p>}

          {inCloud && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button className="btn btn-primary" onClick={runTest} disabled={testing}><Zap size={15} /> {testing ? 'Testing...' : 'Test connection'}</button>
              {cloud.authState === 'signed-in' && <button className="btn" onClick={() => cloudApi.signOut()}><LogOut size={15} /> Sign out</button>}
              <button className="btn" onClick={() => cloudApi.useLocalMode()}><HardDrive size={15} /> Use local mode</button>
            </div>
          )}
          {test && (
            <p data-testid="test-result" className={`mt-3 rounded-lg px-3 py-2 text-xs ${test.ok ? 'bg-emerald-500/10 text-emerald-200' : 'bg-red-500/10 text-red-200'}`}>
              {test.ok ? `Success (${test.ms} ms). ` : 'Failed. '}{test.detail}
            </p>
          )}
        </Card>

        <Card title="Storage settings" subtitle="Controls how much is written to Firestore" icon={Database}>
          {inCloud ? (
            <>
              <div className="label mb-2">Save one reading every</div>
              <Segmented value={prefs.storageIntervalSec} onChange={(v) => actions.setCloudSetting('storageIntervalSec', v)}
                options={[5, 10, 30, 60].map((s) => ({ value: s, label: `${s} s` }))} />
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                About <b className="mono text-slate-200">{writesPerDay.toLocaleString()}</b> readings per day while the simulation runs 24 h
                (the free Firestore plan allows 20,000 writes per day). Changes of risk level are always saved immediately, whatever the interval.
              </p>
              <div className="label mb-2 mt-4">Delete readings automatically after</div>
              <Segmented value={prefs.retentionDays} onChange={(v) => actions.setCloudSetting('retentionDays', v)}
                options={[7, 30, 90].map((d) => ({ value: d, label: `${d} days` }))} />
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                Each reading carries an <span className="mono">expireAt</span> date. Create a TTL policy once in the Firebase Console
                (Firestore &gt; Time-to-live, collection <span className="mono">sensor_readings</span>, field <span className="mono">expireAt</span>) and Firestore deletes old readings for free.
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-400">In local mode every reading is stored in this browser (newest 5000). The storage interval applies to Firestore only.</p>
          )}
        </Card>

        <Card title="Where your data lives" subtitle="Loaded in this session" icon={ShieldCheck}>
          <Row k="Readings in memory">{readings.length}</Row>
          <Row k="Alerts">{alerts.length}</Row>
          <Row k="Notifications">{notifications.length}</Row>
          <Row k="Preferences">This browser (localStorage)</Row>
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            In cloud mode the Firestore collections are <span className="mono">sensor_readings</span>, <span className="mono">alerts</span>,
            <span className="mono"> notifications</span> and <span className="mono">system_settings</span>. Only UI preferences stay in the browser.
            Access is limited by your Firestore Security Rules and sign-in (see <span className="mono">firestore.rules</span>).
          </p>
        </Card>

        {inCloud && (
          <Card title="Import local data" subtitle="One-time upload of data saved in this browser (Phase 4)" icon={Upload}>
            <p className="text-sm text-slate-300">If you used the app before Firebase was enabled, copy those readings, alerts and notifications to Firestore. Existing items are never duplicated.</p>
            <button className="btn mt-3" onClick={() => setConfirmUpload(true)} disabled={cloud.state !== 'connected'}><Upload size={15} /> Upload local data</button>
            {upload && <p className="mt-3 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200" data-testid="upload-result">Queued {upload.readings} readings, {upload.alerts} alerts and {upload.notifications} notifications for upload.</p>}
          </Card>
        )}
      </div>

      <ConfirmDialog open={confirmUpload} title="Upload data saved in this browser?" danger={false}
        message="Readings, alerts and notifications stored locally by earlier versions are copied into your Firestore database. This uses write quota (one write per item)."
        confirmLabel="Upload"
        onCancel={() => setConfirmUpload(false)}
        onConfirm={() => { setUpload(actions.uploadLocalData()); setConfirmUpload(false); }} />
    </div>
  );
}
