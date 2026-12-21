/**
 * Turns Firebase errors into a connection state + a message a beginner can act on.
 * state: 'offline' (temporary, data is queued) or 'error' (needs the user to fix something).
 */
export function describeFirebaseError(err) {
  const code = String(err?.code || '').replace(/^firestore\//, '');
  const raw = err?.message ? String(err.message) : '';
  const t = (state, title, hint) => ({ state, code: code || 'unknown', title, hint, raw });

  switch (code) {
    case 'permission-denied':
      return t('error', 'Permission denied by Firestore', 'Your Security Rules rejected the request. Check that you are signed in and that the rules from firestore.rules are published (Firebase Console > Firestore > Rules).');
    case 'unauthenticated':
    case 'auth/requires-recent-login':
      return t('error', 'Not signed in', 'Sign in again. If you use anonymous sign-in, enable it in Firebase Console > Authentication > Sign-in method.');
    case 'unavailable':
    case 'deadline-exceeded':
    case 'cancelled':
    case 'auth/network-request-failed':
      return t('offline', 'Cannot reach Firestore', 'Check your internet connection. Readings are kept on this device and will sync automatically when the connection returns.');
    case 'not-found':
      return t('error', 'Firestore database not found', 'Create the database first: Firebase Console > Build > Firestore Database > Create database. Also check VITE_FIREBASE_PROJECT_ID.');
    case 'failed-precondition':
      return t('error', 'Firestore precondition failed', 'A query may need an index (open the link in the browser console) or another tab uses an incompatible offline cache.');
    case 'resource-exhausted':
      return t('error', 'Firestore quota exceeded', 'The free daily limit was reached. Writes resume after the quota resets, or raise the storage interval on the Cloud page to write less.');
    case 'invalid-argument':
      return t('error', 'Firestore rejected the data', 'A document had an invalid value. See the browser console for details.');
    case 'auth/operation-not-allowed':
      return t('error', 'Sign-in method is disabled', 'Enable it in Firebase Console > Authentication > Sign-in method (Anonymous, or Email/Password).');
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return t('error', 'Wrong email or password', 'Use the user you created in Firebase Console > Authentication > Users.');
    case 'auth/too-many-requests':
      return t('error', 'Too many sign-in attempts', 'Wait a few minutes and try again.');
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/invalid-api-key':
      return t('error', 'Invalid API key', 'Check VITE_FIREBASE_API_KEY in your .env file and restart the dev server.');
    default:
      return t('error', raw || 'Unexpected Firebase error', 'See the browser console for details.');
  }
}
