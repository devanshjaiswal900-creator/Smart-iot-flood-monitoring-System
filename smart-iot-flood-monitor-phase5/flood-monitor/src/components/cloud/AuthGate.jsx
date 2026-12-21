import { useState } from 'react';
import { HardDrive, KeyRound, LogIn, ShieldCheck } from 'lucide-react';
import { useMonitoring } from '../../context/MonitoringContext';

/** Shown when Firebase is configured but nobody is signed in (password mode, or after sign-out). */
export default function AuthGate() {
  const { cloud, cloudApi } = useMonitoring();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const password_mode = cloud.authMode === 'password';

  const submit = (e) => {
    e.preventDefault();
    cloudApi.signInPassword(email.trim(), password);
  };

  return (
    <div className="card card-pad mx-auto mt-10 max-w-md" data-testid="auth-gate">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-sky-400/15 text-sky-300"><ShieldCheck size={22} /></span>
        <div>
          <h2 className="text-lg font-bold text-white">Sign in to Firebase</h2>
          <p className="text-xs text-slate-400">Your readings, alerts and notifications are stored in your private Firestore database.</p>
        </div>
      </div>

      {password_mode ? (
        <form onSubmit={submit} className="mt-5 space-y-3">
          <label className="block text-xs text-slate-400">Email
            <input className="input mt-1 w-full" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required aria-label="Email" />
          </label>
          <label className="block text-xs text-slate-400">Password
            <input className="input mt-1 w-full" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required aria-label="Password" />
          </label>
          {cloud.authError && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-200">{cloud.authError}</p>}
          <button className="btn btn-primary w-full" type="submit" disabled={cloud.authBusy}><LogIn size={16} /> {cloud.authBusy ? 'Signing in...' : 'Sign in'}</button>
          <p className="flex items-start gap-2 text-[11px] text-slate-500"><KeyRound size={13} className="mt-0.5 shrink-0" /> Use the user you created in Firebase Console &gt; Authentication &gt; Users.</p>
        </form>
      ) : (
        <div className="mt-5 space-y-3">
          {cloud.authError && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-200">{cloud.authError}</p>}
          <button className="btn btn-primary w-full" onClick={() => cloudApi.signInAnonymous()}><LogIn size={16} /> Connect anonymously</button>
        </div>
      )}

      <div className="mt-4 border-t border-white/[0.07] pt-4">
        <button className="btn w-full" onClick={() => cloudApi.useLocalMode()}><HardDrive size={16} /> Continue without Firebase (local mode)</button>
        <p className="mt-2 text-[11px] text-slate-500">Local mode keeps data in this browser only, like Phase 4.</p>
      </div>
    </div>
  );
}
