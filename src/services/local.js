import { LOCAL_STORAGE_KEY } from '../data/constants.js';

/** Saves to this browser's localStorage. Throws if storage is blocked. */
export function localBackend() {
  localStorage.getItem(LOCAL_STORAGE_KEY); // throws early if storage is unavailable
  return {
    label: 'Saved in this browser',
    load() {
      const text = localStorage.getItem(LOCAL_STORAGE_KEY);
      return text ? JSON.parse(text) : null;
    },
    async save(data) {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
    },
  };
}
