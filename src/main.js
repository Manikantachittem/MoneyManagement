import './styles.css';
import { $ } from './lib/dom.js';
import { normalize } from './data/finance.js';
import { S, setRenderer, setStatusHandler, setBackend, render, status } from './store.js';
import { render as renderApp } from './render.js';
import { initModal } from './ui/modal.js';
import { initToast } from './ui/toast.js';
import { initActions } from './actions.js';
import { initAuth } from './authController.js';
import { initFirebase } from './services/firebase.js';
import { localBackend } from './services/local.js';
import { firebaseConfig } from './firebase-config.js';

setRenderer(renderApp);
setStatusHandler((text) => {
  $('#st').textContent = text;
});

initModal();
initToast();
initActions();
window.addEventListener('hashchange', render);
render();

/** Without a database, keep data in this browser (or only in memory if storage is blocked). */
function useBrowserStorage(message) {
  try {
    const backend = localBackend();
    S.data = normalize(backend.load());
    setBackend(backend);
    S.mode = 'local';
    S.banner = message;
    status(backend.label);
  } catch {
    setBackend(null);
    S.mode = 'memory';
    S.banner = 'Your browser blocks saving here, so changes will be lost when you close the page.';
    status('Not saved');
  }
  render();
}

// `npm run dev:local` runs everything on this computer (Firebase emulators + Plaid sandbox), on a demo project.
const useEmulators = import.meta.env.VITE_EMULATORS === '1';
const config = useEmulators ? { ...firebaseConfig, projectId: 'demo-mymoney', authDomain: 'demo-mymoney.firebaseapp.com' } : firebaseConfig;

if (initFirebase(config, useEmulators)) initAuth();
else useBrowserStorage('No database is set up yet (see src/firebase-config.js), so data is saved in this browser only.');
