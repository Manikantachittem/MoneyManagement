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
