import { esc } from '../lib/dom.js';
import { num, pct, today, parseDate, shortDate } from '../lib/format.js';
import { KIND_NAME, CARD_GRADIENTS, DEFAULT_CARD_GRADIENT } from '../data/constants.js';
import { totals, isCredit, nextDue } from '../data/finance.js';
import { S, m, itemsOf, allItems } from '../store.js';
import { icon } from '../ui/icons.js';
import { hero, lastFour } from './common.js';

const synced = (i) => {
  const c = S.connections[i.itemId] || {};
  const when = c.lastSync ? ' · updated ' + shortDate(new Date(c.lastSync)) : '';
  const warn = c.status && c.status !== 'ok' ? ` <button class="link" data-relink="${esc(i.itemId)}">Reconnect</button>` : '';
  return `<span class="sub">Synced from ${esc(i.institution || 'your bank')}${esc(when)}${warn}</span>`;
};
const actions = (i) =>
  i.linked
    ? `<div class="acts">${synced(i)}</div>`
    : `<div class="acts"><button class="mini" data-edit="${esc(i.id)}">Edit</button><button class="mini del" data-del="${esc(i.id)}">Delete</button></div>`;
const note = (i) => (i.note ? `<span class="sub">${esc(i.note)}</span>` : '');
const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;

function header(kind, T) {
  const [label, amount] = { card: ['Owed on credit cards', T.cc], account: ['Cash and deposits', T.cash], invest: ['Current value', T.inv] }[kind];
  let extra = '';
  if (kind === 'account' && T.loan) extra = `<span class="chip">Loans owed ${m(T.loan, 0)}</span>`;
  if (kind === 'invest' && T.cost) extra = `<span class="chip">${T.inv >= T.cost ? '▲' : '▼'} ${m(Math.abs(T.inv - T.cost), 0)} on ${m(T.cost, 0)} invested</span>`;
  return hero(`<p class="lbl">${label}</p><p class="big">${m(amount, 0)}</p>${extra}`);
}

function cardFace(i, from) {
  const credit = isCredit(i);
  const day = parseInt(i.dueDay, 10);
  const limit = num(i.limit);
  const owed = num(i.balance);
  return `<div class="cardwrap">
    <div class="cc" style="background:${CARD_GRADIENTS[i.network] || DEFAULT_CARD_GRADIENT}">
      <div class="top"><span>${esc(i.issuer || i.name)}</span><span>${esc((i.network || '').toUpperCase())}</span></div>
      <div class="chp"></div>
      <div class="num">•••• ${esc(i.last4 || '····')}</div>
      <div class="bt">
        <div><span>${esc(i.name)}</span>${credit ? `<b>${m(owed)} owed</b>` : '<b>Debit card</b>'}</div>
        ${credit && day ? `<div style="text-align:right"><span>Due</span><b>${esc(shortDate(nextDue(day, from)))}</b></div>` : ''}
      </div>
      ${credit && limit ? `<div><div class="ut"><i style="width:${Math.min(100, (owed / limit) * 100)}%"></i></div><span style="font-size:12px;opacity:.85">${pct(owed / limit)} of ${m(limit, 0)} limit used</span></div>` : ''}
    </div>
    ${note(i)}${actions(i)}
  </div>`;
}

function accountRow(i) {
  const loan = i.type === 'Loan';
  const matures = parseDate(i.matures);
  const details =
    esc([i.type || 'Savings', i.bank].filter(Boolean).join(' · ')) +
    lastFour(i) +
    (i.rate !== '' && i.rate != null ? ' · ' + esc(num(i.rate)) + '%' : '') +
    (matures ? ' · matures ' + esc(shortDate(matures)) : '') +
    (loan && num(i.minDue) ? ' · ' + m(num(i.minDue)) + '/month' : '');
  return `<div class="item" style="flex-wrap:wrap">
    ${icon(loan ? 'loan' : 'bank', loan ? 'r' : 'g')}
    <div class="grow"><b>${esc(i.name)}</b><span class="sub">${details}</span>${note(i)}</div>
    <div class="amt" style="color:${loan ? 'var(--neg)' : 'inherit'}">${loan ? '−' : ''}${m(num(i.balance))}</div>
    <div style="flex-basis:100%">${actions(i)}</div>
  </div>`;
}

function investRow(i) {
  const invested = num(i.invested);
  const gain = num(i.value) - invested;
  const details = esc([i.type || 'Other', i.platform].filter(Boolean).join(' · ')) + (i.units ? ' · ' + esc(num(i.units)) + ' units' : '') + ` · ${m(invested)} invested`;
  return `<div class="item" style="flex-wrap:wrap">
    ${icon('chart', 'p')}
    <div class="grow"><b>${esc(i.name)}</b><span class="sub">${details}</span>${note(i)}</div>
    <div class="amt">${m(num(i.value))}${invested ? `<br><span class="gain ${gain < 0 ? 'dn' : 'up'}">${gain >= 0 ? '+' : ''}${pct(gain / invested)}</span>` : ''}</div>
    <div style="flex-basis:100%">${actions(i)}</div>
  </div>`;
}

/** The Cards, Accounts or Investments page. */
export function listView(kind) {
  const list = itemsOf(kind);
  const T = totals(allItems());
  const head = header(kind, T);
  if (!list.length) {
    return head + `<div class="sheet"><div class="w empty wide"><p style="margin:0">No ${KIND_NAME[kind]}s yet.</p><div class="acts"><button class="btn pri" data-add="${kind}">Add your first ${KIND_NAME[kind]}</button></div></div></div>`;
  }
  const title = (word, label) => `<h2>${plural(list.length, word)}<button class="pill" data-add="${kind}">+ Add ${label}</button></h2>`;
  if (kind === 'card') {
    const from = today();
    return head + `<div class="sheet"><div class="w wide">${title('card', 'card')}<div class="cards">${list.map((i) => cardFace(i, from)).join('')}</div></div></div>`;
  }
  if (kind === 'account') {
    return head + `<div class="sheet"><div class="w wide">${title('account', 'account')}${list.map(accountRow).join('')}</div></div>`;
  }
  const total = `<div class="item" style="font-weight:700"><div class="grow">Total</div><div class="amt">${m(T.inv)}<br><span class="gain ${T.inv < T.cost ? 'dn' : 'up'}">${T.inv >= T.cost ? '+' : ''}${m(T.inv - T.cost)}</span></div></div>`;
  return head + `<div class="sheet"><div class="w wide">${title('holding', 'investment')}${list.map(investRow).join('')}${total}</div></div>`;
}
