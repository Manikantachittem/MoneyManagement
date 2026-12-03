/** Shorthand for document.querySelector. */
export const $ = (selector) => document.querySelector(selector);

/** Escape a value for safe use inside HTML text or attributes. */
export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
