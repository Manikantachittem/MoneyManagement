import { S } from './store.js';
import { callFunction } from './services/firebase.js';
import { openPlaidLink } from './services/plaid.js';
import { openModal, closeModal } from './ui/modal.js';
import { toast } from './ui/toast.js';

/** A message people can act on, from a Cloud Functions error. */
function problem(err) {
  console.error(err);
  const code = err?.code || '';
  // An undeployed function shows up as not-found, or as a bare "internal" from the failed request.
  if (code === 'functions/not-found' || (code === 'functions/internal' && err.message === 'internal')) {
    return 'Bank linking is not switched on for this app yet.';
  }
  return err?.message || 'Something went wrong. Try again.';
}

function needsCloud() {
  if (S.mode === 'cloud') return true;
  toast('Sign in to link a bank.');
  return false;
}

/** Link a new bank or card ('bank') or an investment account ('invest'). */
export async function linkBank(purpose) {
  if (!needsCloud()) return;
  closeModal();
  toast('Opening Plaid…');
  try {
    const { linkToken } = await callFunction('plaidLinkToken', { purpose });
    const publicToken = await openPlaidLink(linkToken);
    if (!publicToken) return toast('Linking cancelled');
    toast('Fetching your balances…');
    const res = await callFunction('plaidExchange', { publicToken });
    toast(res.status === 'ok' ? `Linked ${res.institution || 'your bank'}` : `Linked ${res.institution || 'your bank'}, but it could not update yet`);
  } catch (err) {
    toast(problem(err));
  }
}

/** Sign in to a linked bank again (Plaid "update mode"), then sync it. */
export async function relinkBank(itemId) {
  if (!needsCloud()) return;
  closeModal();
  try {
    const { linkToken } = await callFunction('plaidLinkToken', { itemId });
    const publicToken = await openPlaidLink(linkToken);
    if (!publicToken) return toast('Reconnect cancelled');
    toast('Updating…');
    const res = await callFunction('plaidSyncOne', { itemId });
    toast(res.status === 'ok' ? 'Reconnected' : 'Still could not update. Try again later.');
  } catch (err) {
    toast(problem(err));
  }
}

export function unlinkBank(itemId) {
  if (!needsCloud()) return;
  const name = S.connections[itemId]?.institution || 'this bank';
  openModal(
    `Unlink ${name}?`,
    `<p>Its accounts disappear from the app and Plaid stops reading them. You can link it again any time.</p>`,
    'Unlink',
    () => {
      callFunction('plaidUnlink', { itemId })
        .then(() => toast(`Unlinked ${name}`))
        .catch((err) => toast(problem(err)));
    },
    true,
  );
}

export async function refreshLinked() {
  if (!needsCloud()) return;
  closeModal();
  toast('Refreshing…');
  try {
    const res = await callFunction('plaidRefresh');
    toast(res.skipped ? 'Already up to date' : 'Balances refreshed');
  } catch (err) {
    toast(problem(err));
  }
}
