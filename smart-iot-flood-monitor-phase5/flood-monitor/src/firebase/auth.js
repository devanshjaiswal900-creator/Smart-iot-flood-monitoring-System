/**
 * Thin wrapper over Firebase Authentication (SDK functions are injected, so tests can fake them).
 *  mode 'anonymous': the app signs in silently. Easiest, but anyone who opens the app gets access
 *                    (good for a demo; see FIREBASE_SETUP.md for the risk).
 *  mode 'password' : the user must sign in with an account you created in the Firebase Console.
 *                    Turn off "sign-up" there and only your account can ever get in.
 */
export function createAuthService({ fa, auth, mode }) {
  return {
    mode,
    onChange(cb) {
      return fa.onAuthStateChanged(
        auth,
        (u) => cb(u ? { uid: u.uid, email: u.email ?? null, anonymous: !!u.isAnonymous } : null),
        (err) => cb(null, err),
      );
    },
    signInAnonymous: () => fa.signInAnonymously(auth),
    signInPassword: (email, password) => fa.signInWithEmailAndPassword(auth, email, password),
    signOut: () => fa.signOut(auth),
  };
}
