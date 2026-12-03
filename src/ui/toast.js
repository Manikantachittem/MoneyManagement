import { $ } from '../lib/dom.js';
import { change } from '../store.js';

let undoFn = null;
let hideTimer = null;

/** Show a short message; pass `undo` to offer an Undo button for 6 seconds. */
export function toast(message, undo) {
  $('#tm').textContent = message;
  undoFn = undo || null;
  $('#tu').hidden = !undo;
  $('#toast').classList.add('on');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => $('#toast').classList.remove('on'), 6000);
}

export function initToast() {
  $('#tu').onclick = () => {
    if (undoFn) {
      undoFn();
      undoFn = null;
      change();
    }
    $('#toast').classList.remove('on');
  };
}
