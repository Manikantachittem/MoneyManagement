import { normalize } from './data/finance.js';
import { money as fmtMoney, moneyHtml, compact as fmtCompact } from './lib/format.js';

/**
 * App state shared by every module.
 * data:    { currency, items } — what gets saved
 * mode:    'loading' | 'auth' | 'verify' | 'cloud' | 'local' | 'memory'
 * banner:  notice shown above the content
 * loadMsg: notice shown while loading
 * user:    the signed-in Firebase user, or null
 * linked:  accounts synced from linked banks (read-only, kept by the server)
 * connections: { [itemId]: { institution, status, error, lastSync } } for each linked bank
 */
export const S = {
  data: normalize(null),
  mode: 'loading',
  banner: '',
  loadMsg: '',
  user: null,
  linked: [],
  connections: {},
};

// Currency helpers that use the current currency.
export const money = (value, digits) => fmtMoney(value, S.data.currency, digits);
export const m = (value, digits) => moneyHtml(value, S.data.currency, digits);
export const compact = (value) => fmtCompact(value, S.data.currency);
/** Linked accounts in another currency than the one shown; they're left out of totals. */
export const otherCurrencyLinked = () => S.linked.filter((i) => i.currency && i.currency !== S.data.currency);

/**
 * Everything to show: items added by hand plus linked accounts in the shown currency.
 * "Mark paid" on a linked card is remembered in data.linkedPaid, since linked items aren't saved by the app.
 */
export function allItems() {
  const paid = S.data.linkedPaid || {};
  const linked = S.linked
    .filter((i) => !i.currency || i.currency === S.data.currency)
    .map((i) => (paid[i.id] !== undefined ? { ...i, paidFor: paid[i.id] } : i));
  return [...S.data.items, ...linked];
}
export const itemsOf = (kind) => allItems().filter((i) => i.kind === kind);

// --- Rendering hook -------------------------------------------------------
let renderFn = () => {};
export const setRenderer = (fn) => {
  renderFn = fn;
};
export const render = () => renderFn();

// --- Status text in the top bar --------------------------------------------
let statusFn = () => {};
export const setStatusHandler = (fn) => {
  statusFn = fn;
};
export const status = (text) => statusFn(text);

// --- Saving ----------------------------------------------------------------
// The backend is set when we know where data lives: { save(data), label }.
let backend = null;
export const setBackend = (b) => {
  backend = b;
};

let version = 0;
let savedVersion = 0;
let saving = false;
let timer = null;

/** True when there are local edits that have not been saved yet. */
export const hasUnsavedChanges = () => version !== savedVersion || saving;
/** Mark the current data as saved (after loading it from the backend). */
export const markSaved = () => {
  savedVersion = version;
};

/** Call after every change to S.data: re-renders and saves shortly after. */
export function change() {
  version++;
  render();
  clearTimeout(timer);
  timer = setTimeout(flush, 400);
  status('Saving…');
}

async function flush() {
  if (saving) {
    timer = setTimeout(flush, 300);
    return;
  }
  saving = true;
  const v = version;
  const body = JSON.parse(JSON.stringify(S.data));
  try {
    if (backend) await backend.save(body);
    savedVersion = v;
    status(backend ? backend.label : 'Not saved');
  } catch (err) {
    console.error(err);
    status('Save failed, retrying');
    setTimeout(() => {
      if (savedVersion !== version) flush();
    }, 5000);
  }
  saving = false;
  if (version !== v) flush();
}
