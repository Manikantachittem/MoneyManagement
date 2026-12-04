/**
 * Plaid Link: the pop-up where people pick their bank and sign in there.
 * Plaid requires loading its script from their CDN rather than bundling it.
 */
const SCRIPT = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';
let loading = null;

function loadScript() {
  if (window.Plaid) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SCRIPT;
      s.onload = resolve;
      s.onerror = () => {
        loading = null;
        reject(new Error('Could not load Plaid. Check your connection or ad blocker.'));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/**
 * Open Plaid Link with a link token from the server.
 * Resolves to the public token when the person finishes, or null if they close it.
 */
export async function openPlaidLink(linkToken) {
  await loadScript();
  return new Promise((resolve, reject) => {
    const handler = window.Plaid.create({
      token: linkToken,
      onSuccess: (publicToken) => {
        handler.destroy();
        resolve(publicToken);
      },
      onExit: (err) => {
        handler.destroy();
        if (err && err.error_code !== 'USER_EXIT' && err.display_message) reject(new Error(err.display_message));
        else resolve(null);
      },
    });
    handler.open();
  });
}
