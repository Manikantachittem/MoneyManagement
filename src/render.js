import { $, esc } from './lib/dom.js';
import { S, otherCurrencyLinked } from './store.js';
import { overviewView } from './views/overview.js';
import { listView } from './views/lists.js';
import { authView, verifyView } from './views/auth.js';
import { greeting } from './views/common.js';

const VIEWS = {
  overview: overviewView,
  cards: () => listView('card'),
  accounts: () => listView('account'),
  investments: () => listView('invest'),
};

const TITLES = {
  cards: ['Cards', 'Credit and debit cards'],
  accounts: ['Accounts', 'Bank accounts, deposits and loans'],
  investments: ['Investments', 'What you hold and how it is doing'],
};

const firstName = () => (S.user?.displayName || '').trim().split(/\s+/)[0] || '';
const initial = () => ((S.user?.displayName || S.user?.email || 'M').trim()[0] || 'M').toUpperCase();

function pageTitle(view) {
  if (view !== 'overview') return TITLES[view];
  const name = firstName();
  return [greeting() + (name ? ', ' + name : ''), new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })];
}

/** Banners about linked banks: ones that need signing in again, and accounts left out for being in another currency. */
function linkedNotes() {
  let out = '';
  for (const [itemId, c] of Object.entries(S.connections)) {
    if (c.status === 'relogin') out += `<p class="banner">${esc(c.institution || 'A linked bank')} needs you to sign in again. <button class="link" data-relink="${esc(itemId)}">Reconnect</button></p>`;
  }
  const other = otherCurrencyLinked();
  if (other.length) {
    const codes = [...new Set(other.map((i) => i.currency))].join(', ');
    out += `<p class="banner">${other.length} linked account${other.length > 1 ? 's are' : ' is'} in ${esc(codes)}, so ${other.length > 1 ? "they're" : "it's"} not in these ${esc(S.data.currency)} totals. Change the currency in Settings to see ${other.length > 1 ? 'them' : 'it'}.</p>`;
  }
  return out;
}

export function render() {
  const view = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'overview';
  for (const a of document.querySelectorAll('#nav a')) {
    if (a.getAttribute('href') === '#' + view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  const bare = S.mode === 'auth' || S.mode === 'verify' || S.mode === 'loading';
  $('#nav').hidden = bare;
  $('#shell').classList.toggle('bare', bare);
  $('#me').hidden = bare;
  $('#plus').hidden = bare;
  $('#me').textContent = initial();
  $('#topbar').hidden = S.mode === 'auth' || S.mode === 'verify';

  const [title, subtitle] = S.mode === 'loading' ? ['My money', ''] : pageTitle(view);
  $('#ttl').textContent = title;
  $('#sub').textContent = subtitle;

  if (S.mode === 'auth') return void ($('#app').innerHTML = authView());
  if (S.mode === 'verify') return void ($('#app').innerHTML = verifyView());
  if (S.mode === 'loading') {
    $('#app').innerHTML = `<p class="loading">Loading your money…</p>${S.loadMsg ? `<p class="banner">${esc(S.loadMsg)}</p>` : ''}`;
    return;
  }

  let html = VIEWS[view]();
  const hasSample = S.data.items.some((i) => i.sample);
  const notes =
    (S.banner ? `<p class="banner">${esc(S.banner)}</p>` : '') +
    (hasSample ? `<p class="banner">You're looking at sample data. <button class="link" data-act="unsample">Remove it</button></p>` : '') +
    linkedNotes();
  if (notes) html = html.replace('<div class="sheet">', '<div class="sheet">' + notes);
  $('#app').innerHTML = html;
}
