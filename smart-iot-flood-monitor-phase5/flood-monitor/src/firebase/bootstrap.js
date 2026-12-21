import { createAuthService } from './auth';
import { CloudSync } from './cloudSync';
import { getFirebaseConfig } from './config';
import { describeFirebaseError } from './errors';

/** Loads the real Firebase SDK on demand (code-split, so local mode never downloads it). */
export async function loadFirebaseSdk() {
  const [app, firestore, auth] = await Promise.all([import('firebase/app'), import('firebase/firestore'), import('firebase/auth')]);
  return { app, firestore, auth };
}

/** Firestore with an IndexedDB cache (offline reads and queued writes survive a refresh); falls back to memory cache. */
export function initFirestoreDb(fs, app) {
  try {
    return fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  } catch {
    return fs.getFirestore(app);
  }
}

/**
 * Owns the Firebase lifecycle: configuration check -> SDK -> auth -> CloudSync.
 * The MonitoringStore never imports Firebase; it only receives the CloudSync object.
 */
export function createCloudController({ store, loadSdk = loadFirebaseSdk, env, syncOptions = {} }) {
  let cfg = null;
  let sdk = null;
  let db = null;
  let auth = null;
  let sync = null;
  let inited = false;
  let triedAnonymous = false;
  let localChosen = false;

  const fail = (err) => {
    const d = describeFirebaseError(err);
    store.setCloudStatus({ state: d.state === 'offline' ? 'offline' : 'error', detail: `${d.title}. ${d.hint}`, error: { code: d.code, title: d.title, hint: d.hint }, authBusy: false });
    return d;
  };

  const stopSync = () => {
    if (!sync) return;
    sync.stop();
    store.detachSync();
    sync = null;
  };

  const startSync = () => {
    if (sync || localChosen) return;
    sync = new CloudSync({
      fs: sdk.firestore, db, stationId: cfg.stationId, retentionDays: store.getState().prefs.retentionDays,
      hooks: store.cloudHooks(), ...syncOptions,
    });
    store.attachSync(sync);
    sync.start();
  };

  const onUser = (user, err) => {
    if (err) { fail(err); return; }
    if (user) {
      store.setCloudStatus({ authState: 'signed-in', user, authBusy: false });
      startSync();
      return;
    }
    stopSync();
    store.setCloudStatus({ authState: 'signed-out', state: 'disabled', detail: 'Signed out of Firebase.', user: null });
    if (cfg.authMode === 'anonymous' && !triedAnonymous && !localChosen) {
      triedAnonymous = true;
      store.setCloudStatus({ authState: 'signing-in', state: 'connecting', detail: 'Signing in anonymously...' });
      authSvc.signInAnonymous().catch(fail);
    }
  };

  let authSvc = null;

  return {
    async init() {
      if (inited) return;
      inited = true;
      cfg = getFirebaseConfig(env);
      if (!cfg.configured) {
        store.setCloudStatus({
          configured: false, mode: 'local', state: 'disabled', authState: 'none',
          detail: `Firebase is not configured (missing ${cfg.missing.join(', ')}). Running in local mode. See FIREBASE_SETUP.md.`,
        });
        return;
      }
      store.setCloudStatus({ configured: true, authMode: cfg.authMode, state: 'connecting', detail: 'Loading Firebase...' });
      try {
        sdk = await loadSdk();
        const app = sdk.app.initializeApp(cfg.config);
        db = initFirestoreDb(sdk.firestore, app);
        auth = sdk.auth.getAuth(app);
        authSvc = createAuthService({ fa: sdk.auth, auth, mode: cfg.authMode });
      } catch (err) {
        fail(err);
        return;
      }
      authSvc.onChange(onUser);
    },

    async signInPassword(email, password) {
      store.setCloudStatus({ authBusy: true, error: null, authError: null });
      try {
        await authSvc.signInPassword(email, password);
        return { ok: true };
      } catch (err) {
        const d = describeFirebaseError(err);
        store.setCloudStatus({ authBusy: false, authError: `${d.title}. ${d.hint}` });
        return { ok: false, message: d.title };
      }
    },

    async signInAnonymous() {
      triedAnonymous = true;
      localChosen = false;
      try { await authSvc.signInAnonymous(); } catch (err) { fail(err); }
    },

    async signOut() {
      triedAnonymous = true; // an explicit sign-out must show the sign-in screen, not silently sign in again
      stopSync();
      store.clearCloudData();
      try { await authSvc.signOut(); } catch (err) { fail(err); }
    },

    /** "Continue without Firebase": uses localStorage like Phase 4. */
    useLocalMode() {
      localChosen = true;
      stopSync();
      store.enableLocalMode();
    },

    retry() {
      if (sync) sync.retry();
      else if (authSvc && !localChosen) { triedAnonymous = false; onUser(null); }
    },

    testConnection: () => (sync ? sync.testConnection() : Promise.resolve({ ok: false, ms: 0, detail: 'Not connected to Firebase yet.' })),
    getSync: () => sync,
  };
}
