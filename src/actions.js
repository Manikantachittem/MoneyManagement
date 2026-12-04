import { $, esc } from './lib/dom.js';
import { today } from './lib/format.js';
import { normalize, sampleData } from './data/finance.js';
import { S, change } from './store.js';
import { editItem } from './ui/itemForm.js';
import { openModal } from './ui/modal.js';
import { toast } from './ui/toast.js';
import { openSettings, openAddPicker } from './views/settings.js';
import { linkBank, relinkBank, unlinkBank, refreshLinked } from './linking.js';

function deleteItem(id) {
  const index = S.data.items.findIndex((i) => i.id === id);
  if (index < 0) return;
  const [item] = S.data.items.splice(index, 1);
  change();
  toast('Deleted ' + item.name, () => S.data.items.splice(index, 0, item));
}

function togglePaid(id, month) {
  const linked = S.linked.find((i) => i.id === id);
  if (linked) return toggleLinkedPaid(linked, month);
  const item = S.data.items.find((i) => i.id === id);
  if (!item) return;
  const before = item.paidFor || '';
  item.paidFor = item.paidFor === month ? '' : month;
  change();
  toast(item.paidFor ? `Marked ${item.name} paid` : 'Marked unpaid', () => {
    item.paidFor = before;
  });
}

/** Linked cards aren't saved by the app, so remember "paid" for them in data.linkedPaid. */
function toggleLinkedPaid(item, month) {
  const map = (S.data.linkedPaid ||= {});
  const had = Object.prototype.hasOwnProperty.call(map, item.id);
  const before = map[item.id];
  const current = had ? before : item.paidFor || '';
  map[item.id] = current === month ? '' : month;
  change();
  toast(map[item.id] ? `Marked ${item.name} paid` : 'Marked unpaid', () => {
    if (had) map[item.id] = before;
    else delete map[item.id];
  });
}

function copyBackup() {
  const text = JSON.stringify(S.data);
  const show = () => openModal('Your backup', `<p>Select all of this text and copy it somewhere safe.</p><label class="w2">Backup<textarea readonly>${esc(text)}</textarea></label>`, 'Done', () => {});
  try {
    navigator.clipboard.writeText(text).then(() => toast('Backup copied'), show);
  } catch {
    show();
  }
}

function restoreBackup() {
  openModal('Restore from backup', '<p>Paste a backup you copied earlier. It replaces everything here now.</p><label class="w2">Backup text<textarea name="b"></textarea></label>', 'Restore', (fd) => {
    let parsed;
    try {
      parsed = JSON.parse(String(fd.get('b')));
    } catch {
      return 'That text is not a valid backup.';
    }
    if (!parsed || !Array.isArray(parsed.items)) return 'That text is not a valid backup.';
    const before = S.data;
    S.data = normalize(parsed);
    change();
    toast('Backup restored', () => {
      S.data = before;
    });
  });
}

function deleteAll() {
  openModal('Delete all data?', '<p>This removes every card, account and investment. You can undo for a few seconds afterwards.</p>', 'Delete everything', () => {
    const before = S.data.items;
    S.data.items = [];
    change();
    toast('All data deleted', () => {
      S.data.items = before;
    });
  }, true);
}

const ACTIONS = {
  sample: () => {
    S.data.items.push(...sampleData(today()));
    change();
  },
  unsample: () => {
    const before = S.data.items;
    S.data.items = before.filter((i) => !i.sample);
    change();
    toast('Sample data removed', () => {
      S.data.items = before;
    });
  },
  'link-bank': () => linkBank('bank'),
  'link-invest': () => linkBank('invest'),
  'refresh-linked': refreshLinked,
  copy: copyBackup,
  restore: restoreBackup,
  wipe: deleteAll,
};

/** Wire up buttons that change data (data-add, data-edit, data-del, data-paid, data-act). */
export function initActions() {
  document.addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    const d = button.dataset;
    if (d.add) editItem(d.add);
    else if (d.edit) {
      const item = S.data.items.find((i) => i.id === d.edit);
      if (item) editItem(item.kind, item.id);
    } else if (d.del) deleteItem(d.del);
    else if (d.paid) togglePaid(d.paid, d.ym);
    else if (d.relink) relinkBank(d.relink);
    else if (d.unlink) unlinkBank(d.unlink);
    else if (ACTIONS[d.act]) ACTIONS[d.act]();
  });

  $('#me').onclick = openSettings;
  $('#plus').onclick = openAddPicker;
  $('#ff').addEventListener('change', (e) => {
    if (e.target.id === 'cur2') {
      S.data.currency = e.target.value;
      change();
    }
  });
}
