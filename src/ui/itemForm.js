import { $, esc } from '../lib/dom.js';
import { uid } from '../lib/format.js';
import { FIELDS, KIND_NAME } from '../data/constants.js';
import { buildItem } from '../data/validation.js';
import { S, change } from '../store.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';

function fieldHtml(f, item) {
  const v = item[f.k] ?? '';
  const attrs = `id="f_${f.k}" name="${f.k}"`;
  let input;
  if (f.opt) input = `<select ${attrs}>${f.opt.map((o) => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  else if (f.t === 'last4') input = `<input ${attrs} value="${esc(v)}" inputmode="numeric" maxlength="4" placeholder="1234" autocomplete="off">`;
  else if (f.t === 'money' || f.t === 'num') input = `<input ${attrs} type="number" step="any" inputmode="decimal" value="${esc(v)}">`;
  else if (f.t === 'day') input = `<input ${attrs} type="number" min="1" max="31" step="1" inputmode="numeric" value="${esc(v)}">`;
  else if (f.t === 'date') input = `<input ${attrs} type="date" value="${esc(v)}">`;
  else input = `<input ${attrs} value="${esc(v)}" autocomplete="off"${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}>`;
  return `<label class="${f.wide ? 'w2' : ''}"${f.if ? ` data-if="${esc(f.if)}"` : ''}>${esc(f.l)}${input}</label>`;
}

/** Open the add or edit form for an item. */
export function editItem(kind, id) {
  const existing = id ? S.data.items.find((i) => i.id === id) : null;
  if (id && !existing) return;
  const fields = FIELDS[kind];
  openModal((id ? 'Edit ' : 'Add ') + KIND_NAME[kind], fields.map((f) => fieldHtml(f, existing || { kind })).join(''), 'Save', (formData) => {
    const values = Object.fromEntries(formData.entries());
    const hidden = new Set(fields.filter((f) => $(`#ff [name="${f.k}"]`)?.closest('label')?.hidden).map((f) => f.k));
    const { item, error } = buildItem(fields, values, { ...(existing || {}), kind, id: id || uid() }, hidden);
    if (error) return error;
    if (id) S.data.items = S.data.items.map((i) => (i.id === id ? item : i));
    else S.data.items.push(item);
    change();
    toast(id ? 'Saved' : 'Added ' + item.name);
  });
}
