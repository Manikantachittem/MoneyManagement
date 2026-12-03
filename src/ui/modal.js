import { $ } from '../lib/dom.js';

let onSave = null;

/**
 * Open the dialog.
 * title: heading; inner: HTML for the form body; label: save button text ('' hides it,
 * 'Done' also hides Cancel); fn(formData) returns an error message or nothing; danger: red button.
 */
export function openModal(title, inner, label, fn, danger = false) {
  $('#dt').textContent = title;
  $('#ff').innerHTML = inner;
  $('#ff').className = 'f';
  $('#fnote').textContent = '';
  $('#sv').textContent = label;
  $('#sv').hidden = !label;
  $('#cx').hidden = label === 'Done';
  $('#sv').className = danger ? 'btn dng' : 'btn pri';
  onSave = fn;
  $('#ov').classList.add('on');
  applyConditions();
  setTimeout(() => ($('#ff').querySelector('input,select,textarea') || $('#sv')).focus(), 30);
}

export function closeModal() {
  $('#ov').classList.remove('on');
  onSave = null;
}

/** Make the dialog body a single column. */
export const singleColumn = () => $('#ff').classList.add('one');

/** Show or hide fields marked data-if="field=value". */
export function applyConditions() {
  for (const label of $('#ff').querySelectorAll('[data-if]')) {
    const [key, value] = label.dataset.if.split('=');
    const control = $('#ff').querySelector(`[name="${key}"]`);
    label.hidden = !!control && control.value !== value;
  }
}

export function initModal() {
  $('#ff').addEventListener('change', applyConditions);
  $('#cx').onclick = closeModal;
  $('#ov').addEventListener('click', (e) => {
    if (e.target.id === 'ov') closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#ov').classList.contains('on')) closeModal();
  });
  $('#fm').addEventListener('submit', (e) => {
    e.preventDefault();
    const error = onSave && onSave(new FormData($('#fm')));
    if (error) $('#fnote').textContent = error;
    else closeModal();
  });
}
