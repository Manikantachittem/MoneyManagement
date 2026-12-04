import { esc } from '../lib/dom.js';
import { CURRENCIES } from '../data/constants.js';
import { S } from '../store.js';
import { shortDate } from '../lib/format.js';
import { openModal, singleColumn } from '../ui/modal.js';
import { icon } from '../ui/icons.js';

function linkedSection() {
  const rows = Object.entries(S.connections)
    .map(([itemId, c]) => {
      const count = S.linked.filter((i) => i.itemId === itemId).length;
      const state =
        c.status === 'ok'
          ? `${count} account${count === 1 ? '' : 's'}${c.lastSync ? ' · updated ' + shortDate(new Date(c.lastSync)) : ''}`
          : c.error || 'Needs attention';
      return `<div class="item" style="padding:6px 0">${icon('bank', c.status === 'ok' ? 'g' : 'r')}
        <div class="grow"><b>${esc(c.institution || 'Bank')}</b><span class="sub">${esc(state)}</span></div>
        ${c.status === 'ok' ? '' : `<button type="button" class="mini" data-relink="${esc(itemId)}">Reconnect</button>`}
        <button type="button" class="mini del" data-unlink="${esc(itemId)}">Unlink</button></div>`;
    })
    .join('');
  return `<div><b>Linked banks</b><p class="note" style="margin:2px 0 8px">Balances, cards and investments update on their own every morning through Plaid. Your bank password goes to Plaid, never to this app.</p>
    ${rows}
    <div class="acts"><button type="button" class="btn" data-act="link-bank">Link a bank or card</button><button type="button" class="btn" data-act="link-invest">Link investments</button>${rows ? '<button type="button" class="btn" data-act="refresh-linked">Refresh now</button>' : ''}</div></div>`;
}

export function openSettings() {
  const local = S.mode !== 'cloud';
  const where = local ? 'Saved in this browser only.' : 'Saved in your own Google Cloud Firestore database; each login sees only its own data.';
  openModal(
    'Settings',
    `<div class="set w2">
      <label>Currency shown<select name="cur" id="cur2">${CURRENCIES.map((c) => `<option${c === S.data.currency ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
      ${local ? '' : linkedSection()}
      <div><b>Backup</b><p class="note" style="margin:2px 0 8px">Copy everything as text to keep somewhere safe, or paste a backup back in.</p>
        <div class="acts"><button type="button" class="btn" data-act="copy">Copy backup</button><button type="button" class="btn" data-act="restore">Restore</button><button type="button" class="btn" data-act="wipe" style="color:var(--neg)">Delete all</button></div></div>
      <div class="item" style="padding:0">${icon('lock', 'p')}<p class="note" style="margin:0">${where} Store only the last 4 digits of cards and accounts, never full numbers, CVVs, PINs or passwords.</p></div>
      ${local ? '' : `<button type="button" class="btn full" data-act="signout" style="color:var(--neg)">Sign out${S.user?.email ? ' (' + esc(S.user.email) + ')' : ''}</button>`}
    </div>`,
    'Done',
    () => {},
  );
  singleColumn();
}

export function openAddPicker() {
  openModal(
    'Add new',
    `<div class="pick w2">
      <button type="button" data-add="card">${icon('card', 'r')}<span><b>Card</b><span class="sub">Credit or debit card</span></span></button>
      <button type="button" data-add="account">${icon('bank', 'g')}<span><b>Account</b><span class="sub">Savings, current, deposit, wallet or loan</span></span></button>
      <button type="button" data-add="invest">${icon('chart', 'p')}<span><b>Investment</b><span class="sub">Stocks, funds, gold, crypto and more</span></span></button>
    </div>`,
    '',
    null,
  );
  singleColumn();
}
