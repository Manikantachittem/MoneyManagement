import { $ } from './lib/dom.js';
import { emailProblem } from './data/validation.js';
import { normalize } from './data/finance.js';
import { S, render, status, setBackend, markSaved, hasUnsavedChanges } from './store.js';
import { closeModal } from './ui/modal.js';
import * as fb from './services/firebase.js';

let lastVerificationSent = 0;

let stopLinked = () => {};

/** Keep S.linked up to date with the accounts the server syncs from linked banks. */
function followLinked(user) {
  stopLinked();
  stopLinked = fb.watchLinked(user, (doc) => {
    S.linked = Array.isArray(doc.items) ? doc.items.filter((i) => i && i.linked) : [];
    S.connections = doc.connections && typeof doc.connections === 'object' ? doc.connections : {};
    render();
  });
}

async function loadUserData(user) {
  S.user = user;
  S.mode = 'loading';
  render();
  try {
    const backend = fb.cloudBackend(user);
    const data = await backend.load();
    setBackend(backend);
    S.data = normalize(data);
    markSaved();
    S.mode = 'cloud';
    S.banner = '';
    status('Saved');
    followLinked(user);
  } catch (err) {
    console.error(err);
    S.loadMsg = "Couldn't load your data: " + (err.message || 'unknown error');
  }
  render();
}

function onUserChanged(user) {
  if (!user) {
    stopLinked();
    stopLinked = () => {};
    S.linked = [];
    S.connections = {};
    S.user = null;
    S.data = normalize(null);
    setBackend(null);
    S.mode = 'auth';
    status('Signed out');
    render();
    return;
  }
  if (location.hash === '#signup') location.hash = 'overview';
  if (!fb.isVerified(user)) {
    S.user = user;
    S.mode = 'verify';
    status('Email not verified');
    render();
    return;
  }
  if (!S.user || S.user.uid !== user.uid || S.mode === 'verify') {
    if (hasUnsavedChanges() && S.user?.uid === user.uid) return;
    loadUserData(user);
  }
}

async function onAuthSubmit(e) {
  if (e.target.id !== 'auth') return;
  e.preventDefault();
  const signingUp = e.target.dataset.mode === 'up';
  const fd = new FormData(e.target);
  const email = String(fd.get('email') || '').trim();
  const password = String(fd.get('pw') || '');
  const out = $('#aerr');
  if (!email || password.length < 8) return void (out.textContent = 'Enter your email and a password of at least 8 characters.');
  if (signingUp) {
    const problem = emailProblem(email);
    if (problem) return void (out.textContent = problem);
    if (password !== String(fd.get('pw2') || '')) return void (out.textContent = "The two passwords don't match.");
  }
  out.textContent = 'Working…';
  try {
    if (signingUp) {
      await fb.signUp(email, password);
      lastVerificationSent = Date.now();
    } else {
      await fb.signIn(email, password);
    }
  } catch (err) {
    out.textContent = fb.authMessage(err, 'Sign-in failed.');
  }
}

async function onGoogle() {
  try {
    await fb.signInWithGoogle();
  } catch (err) {
    if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
      $('#aerr').textContent = fb.authMessage(err, 'Google sign-in failed.');
    }
  }
}

async function onResetPassword() {
  const email = String($('#auth [name=email]')?.value || '').trim();
  const out = $('#aerr');
  if (!email) return void (out.textContent = 'Type your email above first.');
  try {
    await fb.resetPassword(email);
    out.textContent = 'If that email has an account, a reset link is on its way.';
  } catch (err) {
    out.textContent = fb.authMessage(err, 'Could not send the reset email.');
  }
}

async function onResend() {
  const out = $('#aerr');
  const user = fb.currentUser();
  if (!user) return;
  if (Date.now() - lastVerificationSent < 60000) return void (out.textContent = 'A link was sent less than a minute ago. Please wait a moment.');
  try {
    await fb.resendVerification(user);
    lastVerificationSent = Date.now();
    out.style.color = 'var(--pos)';
    out.textContent = 'Sent. Check your inbox.';
  } catch (err) {
    out.style.color = '';
    out.textContent = fb.authMessage(err, 'Could not send the email.');
  }
}

async function onVerified() {
  const out = $('#aerr');
  const user = fb.currentUser();
  if (!user) return;
  out.style.color = '';
  out.textContent = 'Checking…';
  try {
    const fresh = await fb.refreshUser(user);
    if (!fb.isVerified(fresh)) return void (out.textContent = 'Not confirmed yet. Click the link in the email first.');
    await loadUserData(fresh);
  } catch (err) {
    out.textContent = err?.message || 'Could not check right now.';
  }
}

function togglePassword(button) {
  const input = document.getElementById(button.dataset.for);
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  button.setAttribute('aria-pressed', String(show));
  button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  input.focus();
}

const HANDLERS = {
  google: onGoogle,
  reset: onResetPassword,
  resend: onResend,
  verified: onVerified,
  signout: () => {
    closeModal();
    return fb.signOut();
  },
};

/** Wire up sign-in, sign-up and email confirmation, then follow the signed-in user. */
export function initAuth() {
  document.addEventListener('submit', onAuthSubmit);
  document.addEventListener('click', (e) => {
    const eye = e.target.closest('.eye');
    if (eye) return togglePassword(eye);
    const button = e.target.closest('[data-act]');
    const handler = button && HANDLERS[button.dataset.act];
    if (handler) handler();
  });
  fb.watchUser(onUserChanged);
}
