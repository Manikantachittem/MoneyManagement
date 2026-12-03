import { esc } from '../lib/dom.js';
import { S } from '../store.js';
import { EYE, GOOGLE_LOGO } from '../ui/icons.js';

const DEMO_CARDS = `<div class="stack" aria-hidden="true">
  <div class="cc" style="background:linear-gradient(135deg,#1e293b,#475569);left:80px;top:0;transform:rotate(-8deg)"><div class="top"><span>Travel rewards</span><span>MASTERCARD</span></div><div class="chp"></div><div class="num">•••• 7730</div><div class="bt"><span>Credit</span></div></div>
  <div class="cc" style="background:linear-gradient(135deg,#0ea5e9,#6366f1);left:0;top:50px;transform:rotate(4deg)"><div class="top"><span>Everyday cashback</span><span>VISA</span></div><div class="chp"></div><div class="num">•••• 4821</div><div class="bt"><span>Credit</span></div></div>
</div>`;

/** Split-screen layout: gradient art on the left, the form on the right. */
const authShell = (headline, text, inner) =>
  `<div class="auth"><section class="art"><div class="brand"><span class="logo">M</span>My money</div>${DEMO_CARDS}<div><h1>${headline}</h1><p>${text}</p></div></section><div class="authsheet">${inner}</div></div>`;

const passwordField = (id, label, autocomplete) =>
  `<label>${label}<span class="pw"><input name="${id}" id="${id}" type="password" autocomplete="${autocomplete}" minlength="8" required><button type="button" class="eye" data-for="${id}" aria-label="Show password" aria-pressed="false" aria-controls="${id}">${EYE}</button></span></label>`;

const googleButton = (text) => `<button type="button" class="gbtn" data-act="google">${GOOGLE_LOGO}<span>${text}</span></button><div class="or"><span>or</span></div>`;

const emailField = '<label>Email address<input name="email" type="email" autocomplete="email" placeholder="Enter your email address" required></label>';
const errorLine = '<p id="aerr" class="err" role="alert"></p>';

export function signInView() {
  return authShell(
    'All your money, one calm place.',
    'Cards, accounts and investments together, with every due date in view.',
    `<h2>Welcome back</h2>${googleButton('Continue with Google')}
     <form id="auth" data-mode="in" class="f one" novalidate>${emailField}${passwordField('pw', 'Password', 'current-password')}${errorLine}
       <button class="btn pri full" type="submit">Sign in</button>
       <button class="btn ghost" type="button" data-act="reset">Forgot password?</button>
     </form>
     <p class="note" style="text-align:center">New here? <a class="link" href="#signup">Create an account</a></p>`,
  );
}

export function signUpView() {
  return authShell(
    'Start tracking in a minute.',
    'Add your cards, accounts and investments and see your net worth and every due date in one place.',
    `<h2>Sign up</h2>${googleButton('Sign up with Google')}
     <form id="auth" data-mode="up" class="f one" novalidate>${emailField}${passwordField('pw', 'Password (8 or more characters)', 'new-password')}${passwordField('pw2', 'Confirm password', 'new-password')}${errorLine}
       <button class="btn pri full" type="submit">Create account</button>
     </form>
     <p class="note" style="text-align:center">Already have an account? <a class="link" href="#overview">Sign in</a></p>`,
  );
}

export const authView = () => (location.hash === '#signup' ? signUpView() : signInView());

export function verifyView() {
  const email = S.user?.email || 'your email';
  return authShell(
    'One quick check.',
    'Confirming your email keeps your money data tied to you.',
    `<h2>Confirm your email</h2>
     <p style="margin:0">We sent a link to <b>${esc(email)}</b>. Open it to prove the address is yours, then come back here.</p>
     <p class="note" style="margin:0">Can't find it? Check your spam or promotions folder.</p>${errorLine}
     <button class="btn pri full" data-act="verified">I've confirmed it</button>
     <button class="btn full" data-act="resend">Send the link again</button>
     <button class="btn ghost" data-act="signout">Use a different email</button>`,
  );
}
