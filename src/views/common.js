import { esc } from '../lib/dom.js';

/** The gradient summary card at the top of each page. */
export const hero = (inner) => `<section class="hero">${inner}</section>`;

/** " ··4821" after a name when last-4 digits are known. */
export const lastFour = (item) => (item.last4 ? ' ··' + esc(item.last4) : '');

export function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
