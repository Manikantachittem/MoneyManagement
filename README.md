# My money

A private tracker for credit and debit cards, bank accounts, loans and investments, backed by your own Google Cloud Firestore database (through Firebase).

- Net worth, asset allocation and amounts owed at a glance
- Upcoming card and loan due dates with "mark paid"
- Credit utilisation per card
- Investment gain/loss
- Backup and restore as JSON text
- Email + password sign-in; each login sees only its own data (Firestore security rules)
- New email sign-ups must confirm their address through a link before they can see or save any data; the sign-up form also rejects malformed, test, typo'd and disposable addresses

It stores only the last 4 digits of any card or account and refuses anything that looks like a full number. Never store CVVs, PINs or passwords.

## Working on the code

The app is a small Node.js project built with [Vite](https://vite.dev). You need Node.js 20 or newer (the Firebase packages recommend Node 24.12+, and print a warning on older versions, but build and run fine).

```sh
npm install        # once, to download the dependencies
npm run dev        # live-reloading local server at http://localhost:5173
npm test           # unit tests (Vitest)
npm run build      # production build into dist/
npm run preview    # serve the dist/ build locally
npm run deploy     # build, then firebase deploy
```

How the code is laid out:

| Path | What it holds |
| --- | --- |
| `index.html` | Page shell: sidebar, top bar, dialog and toast |
| `src/main.js` | Starts the app: Firebase if configured, otherwise browser storage |
| `src/firebase-config.js` | Your public Firebase web config |
| `src/styles.css` | The Midnight theme |
| `src/store.js` | App state, saving and re-rendering |
| `src/render.js` | Picks the view for the current page and sign-in state |
| `src/actions.js` | Button and link handling |
| `src/authController.js` | Sign in, sign up, Google, email verification |
| `src/services/` | Firebase (auth + Firestore) and browser-storage backends |
| `src/data/` | Pure logic: totals, due dates, validation, field definitions |
| `src/views/` | Overview, list, sign-in and settings screens |
| `src/ui/` | Dialog, add/edit form, toast, icons |
| `tests/` | Unit tests for the pure logic |

## Setup (about 10 minutes)

1. **Create a Firebase project** at <https://console.firebase.google.com> (you can pick an existing Google Cloud project). The free Spark plan is enough.
2. **Turn on sign-in:** *Build > Authentication > Get started > Sign-in method*, enable **Email/Password**.
3. **Create the database:** *Build > Firestore Database > Create database*, choose a location near you, start in **production mode**.
4. **Add the security rules:** in *Firestore > Rules*, replace everything with the contents of [`firestore.rules`](firestore.rules) and click *Publish*.
5. **Register the web app:** *Project settings > General > Your apps > Add app > Web (</>)*. Copy the `firebaseConfig` values into [`src/firebase-config.js`](src/firebase-config.js).
   These values are public by design. **Never** put a service-account key in the app.
6. **Host it** (free) with Firebase Hosting:
   ```sh
   npm install -g firebase-tools
   firebase login
   firebase use --add          # pick your project
   npm run deploy              # builds into dist/, then deploys hosting + firestore rules
   ```
   Your app will be at `https://<project-id>.web.app`. That domain is already allowed for sign-in. If you host elsewhere, add the domain under *Authentication > Settings > Authorized domains*.

If `src/firebase-config.js` is left empty, the app falls back to saving data in the browser's localStorage.

## Moving existing data in

Use *Copy backup* in your old copy of the app and *Restore* here after signing in.

## Linking banks with Plaid (optional)

People can link their bank, card and investment accounts so balances, card bills and holdings fill in on their own. This uses [Plaid](https://plaid.com), which covers banks in the US, Canada, the UK and much of Europe (not India).

How it works:

- The browser opens **Plaid Link**, where the person picks their bank and signs in there. Their bank password goes to Plaid, never to this app.
- Small **Cloud Functions** in [`functions/`](functions/) hold the Plaid keys and every bank access token. Tokens live in `plaidItems/{itemId}`, which no browser can read.
- The functions write the synced accounts to `linked/{uid}`, which only that user can read and nobody but the server can write. The app shows them next to the items added by hand, marked "Synced from …".
- Linked accounts update three ways: as soon as Plaid tells us a bank has new data (**webhooks**, handled by `plaidWebhook`, which checks Plaid's signature on every call), every morning at 06:00 US Eastern time, and from **Settings > Refresh now**. If a bank needs the person to sign in again, a **Reconnect** banner appears. If they revoke access at their bank, the connection is removed.
- "Link a bank or card" also brings in card bills (Liabilities) and any investment accounts at the same bank (Investments) when the bank offers them. "Link investments" is for brokerages such as Fidelity or Vanguard.
- Accounts in another currency than the one shown are left out of the totals, with a note saying so.

### Try it on your computer first (free, no Blaze plan)

`npm run dev:local` runs the whole thing on your computer: the app, sign-in, the database and the Plaid functions, all on Firebase's local emulators with a throwaway demo project. Nothing touches your real Firebase project, and linking uses Plaid's **Sandbox** test banks, so no real bank is involved.

You need **Java 21 or newer** for the database emulator. Check with `java -version`; if it's missing, install the macOS `.pkg` from <https://adoptium.net> (Temurin 21).

1. Get your Plaid **client_id** and **Sandbox secret** from <https://dashboard.plaid.com/developers/keys>.
2. Copy `functions/.secret.local.example` to `functions/.secret.local` and put the two keys in it. That file is ignored by git.
3. Run:
   ```sh
   npm install
   npm run dev:local
   ```
4. Open <http://localhost:5173>. Sign in with **Continue with Google** and pick *Add new account* in the test pop-up (no real Google account is used). You can see the local data at <http://localhost:4000>.
5. Click **Link a bank or card**, choose any bank, and sign in with user `user_good`, password `pass_good`. For investments, use **Link investments** with the same login.

Stop it with Ctrl+C. Local data is wiped each time.

### Setup for the live app

1. **Plaid account:** sign up at <https://dashboard.plaid.com/signup>. Under *Developers > Keys*, copy the **client_id** and the **Sandbox secret**. Sandbox is free and uses test banks (user `user_good`, password `pass_good`).
2. **Blaze plan:** Cloud Functions need Firebase's pay-as-you-go *Blaze* plan (*Firebase console > Upgrade*). A personal app normally stays inside the free allowance, but set a budget alert in Google Cloud Billing.
3. **Store the keys as secrets** (they never go in the code):
   ```sh
   npm install
   npx firebase login
   npx firebase functions:secrets:set PLAID_CLIENT_ID    # then paste the client_id when it asks
   npx firebase functions:secrets:set PLAID_SECRET       # then paste the secret when it asks
   ```
4. **Deploy:** `npm run deploy` (it installs the functions' packages, builds the app and deploys everything; the Firebase CLI comes with `npm install`, so no global install is needed). The first time, it reads `PLAID_ENV` and `PLAID_COUNTRIES` from `functions/.env` (`sandbox` and `US`). The webhook address is worked out automatically (`https://us-central1-<project>.cloudfunctions.net/plaidWebhook`); set `PLAID_WEBHOOK_URL` in `functions/.env` only to override it.
5. **Real banks:** request Production access in the Plaid dashboard, set `PLAID_SECRET` to the production secret, and change `PLAID_ENV` to `production` in `functions/.env`, then `npm run deploy`. Plaid bills Transactions, Liabilities and Investments per linked bank per month in production.
