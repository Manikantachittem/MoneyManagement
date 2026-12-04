import { initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  reload,
  getIdToken,
  GoogleAuthProvider,
  connectAuthEmulator,
} from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, onSnapshot, connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions, httpsCallable, connectFunctionsEmulator } from 'firebase/functions';

let auth = null;
let db = null;
let functions = null;

/** Start Firebase. Returns false when the config is missing. With emulators, everything stays on this computer. */
export function initFirebase(config, emulators = false) {
  if (!config?.apiKey || !config?.projectId) return false;
  const app = initializeApp(config);
  auth = getAuth(app);
  db = getFirestore(app);
  functions = getFunctions(app);
  if (emulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }
  return true;
}

export const currentUser = () => auth?.currentUser ?? null;
export const watchUser = (callback) => onAuthStateChanged(auth, callback);

/** Email users must confirm their address; Google and other providers are confirmed already. */
export const isVerified = (user) => user.emailVerified || user.providerData.some((p) => p && p.providerId !== 'password');

export async function signUp(email, password) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  try {
    await sendEmailVerification(cred.user);
  } catch (err) {
    console.error(err);
  }
  return cred.user;
}
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
export const resendVerification = (user) => sendEmailVerification(user);
export const signOut = () => fbSignOut(auth);

/** Reload the user from the server; returns the fresh user object. */
export async function refreshUser(user) {
  await reload(user);
  const fresh = auth.currentUser;
  if (isVerified(fresh)) await getIdToken(fresh, true); // so Firestore sees email_verified
  return fresh;
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
    } else {
      throw err;
    }
  }
}

/** Firestore storage: one document per user at vaults/{uid}. */
export function cloudBackend(user) {
  const ref = doc(db, 'vaults', user.uid);
  return {
    label: 'Saved',
    async load() {
      const snap = await getDoc(ref);
      return snap.exists() ? snap.data() : null;
    },
    async save(data) {
      await setDoc(ref, { ...data, updatedAt: new Date().toISOString() });
    },
  };
}

/**
 * Accounts synced from linked banks, kept by the server at linked/{uid}. Read-only for the app.
 * Calls back with { items, connections } now and on every change; returns an unsubscribe function.
 */
export function watchLinked(user, callback) {
  return onSnapshot(
    doc(db, 'linked', user.uid),
    (snap) => callback(snap.exists() ? snap.data() : {}),
    (err) => console.error('Linked accounts:', err),
  );
}

/** Call one of our Cloud Functions (see functions/index.js) and return its result. */
export async function callFunction(name, data = {}) {
  const res = await httpsCallable(functions, name)(data);
  return res.data;
}

/** Friendly messages for Firebase auth error codes. */
export const AUTH_MESSAGES = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'No account with that email. Use Create account.',
  'auth/email-already-in-use': 'That email already has an account. Use Sign in.',
  'auth/invalid-email': 'That email address looks wrong.',
  'auth/weak-password': 'Choose a longer password.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/configuration-not-found': 'Sign-in is not set up in Firebase yet (Authentication > Get started).',
  'auth/account-exists-with-different-credential': 'That email already signs in another way. Sign in with email and password instead.',
  'auth/unauthorized-domain': 'This web address is not allowed for Google sign-in yet (Authentication > Settings > Authorized domains).',
  'auth/operation-not-allowed': 'Email sign-in is not turned on in Firebase yet (Authentication > Sign-in method).',
};
export const authMessage = (err, fallback) => AUTH_MESSAGES[err?.code] || err?.message || fallback;
