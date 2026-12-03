import { esc } from '../lib/dom.js';
import { CURRENCIES } from '../data/constants.js';
import { S } from '../store.js';
import { openModal, singleColumn } from '../ui/modal.js';
import { icon } from '../ui/icons.js';

export function openSettings() {
  const local = S.mode !== 'cloud';
  const where = local ? 'Saved in this browser only.' : 'Saved in your own Google Cloud Firestore database; each login sees only its own data.';
  openModal(
    'Settings',
    `<div class="set w2">
      <label>Currency shown<select name="cur" id="cur2">${CURRENCIES.map((c) => `<option${c === S.data.currency ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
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
