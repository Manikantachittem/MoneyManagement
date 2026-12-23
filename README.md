# My money

A private, single-page tracker for credit and debit cards, bank accounts, loans and investments, backed by your own Google Cloud Firestore database (through Firebase).

- Net worth, asset allocation and amounts owed at a glance
- Upcoming card and loan due dates with "mark paid", which asks what you paid and updates the balance and minimum due
- Daily payment reminders by email and phone notification, from 5 days before the due date (setup: [`reminders/README.md`](reminders/README.md))
- Emails when a card's new bill comes out, until its balance and minimum due are entered
- Credit utilisation per card
- Investment gain/loss
- Backup and restore as JSON text
- Email + password sign-in; each login sees only its own data (Firestore security rules)
- Opening the site in a new tab or window asks for sign-in; a refresh keeps you signed in, and closing the tab ends the login
- New email sign-ups must confirm their address through a link before they can see or save any data; the sign-up form also rejects malformed, test, typo'd and disposable addresses

It stores only the last 4 digits of any card or account and refuses anything that looks like a full number. Never store CVVs, PINs or passwords.

## Setup (about 10 minutes)

1. Install **Node.js 20.19+** (or 22.12+) and create a Firebase project at <https://console.firebase.google.com> (you can pick an existing Google Cloud project). The free Spark plan is enough.
2. **Turn on sign-in:** *Build > Authentication > Get started > Sign-in method*, enable **Email/Password**.
3. **Create the database:** *Build > Firestore Database > Create database*, choose a location near you, start in **production mode**.
4. **Add the security rules:** in *Firestore > Rules*, replace everything with the contents of [`firestore.rules`](firestore.rules) and click *Publish*.
5. **Register the web app:** *Project settings > General > Your apps > Add app > Web (</>)*. Copy the `firebaseConfig` values into [`config.js`](config.js).
   These values are public by design. **Never** put a service-account key in the app.
6. **Install dependencies and run locally:**
   ```sh
   npm install
   npm run dev
   ```
   Vite serves the app locally. Use `npm run build` to create the production files in `dist/`.
7. **Host it** (free) with Firebase Hosting:
   ```sh
   npm install -g firebase-tools
   firebase login
   firebase use --add          # pick your project
   npm run build
   firebase deploy             # deploys hosting + firestore rules
   ```
   Your app will be at `https://<project-id>.web.app`. That domain is already allowed for sign-in. If you host elsewhere, add the domain under *Authentication > Settings > Authorized domains*.

If `config.js` is left empty, the app falls back to saving data in the browser's localStorage.

## Deploying

Nothing deploys by itself. You start it on GitHub and pick a branch and an environment:

| Environment | Address | Data |
| --- | --- | --- |
| `dev` | <https://affable-tangent-466122-f1.web.app> | Its own test logins and database |
| `qa` | <https://bubbly-sentinel-467818-e6.web.app> | Its own test logins and database |
| `production` | <https://moneymanagement-233c1.web.app> | Real users |

1. Open the [Deploy workflow](https://github.com/Manikantachittem/moneymanagement/actions/workflows/deploy.yml) and click *Run workflow*.
2. Pick the branch and the environment, then click the green *Run workflow* button.
3. Try new work on `dev`. Deploy it to `qa` for the final check, merge it into `main`, then deploy `main` to `production`.

Each run tests and builds the app first, and publishes the site and `firestore.rules` only if that passes. Production takes only `main`, and only code that was deployed to `qa`. If `main` has anything `qa` didn't, deploy `main` to `qa` and check it there first.

### Setup (once)

1. **Merge this into `main`.** GitHub shows the *Run workflow* button only for workflows on `main`, and a branch can be deployed once it contains this workflow too.
2. **Create the test projects and let GitHub deploy.** Open [Google Cloud Shell](https://shell.cloud.google.com/?project=moneymanagement-233c1) with the Google account that owns the Firebase project, paste this, and click *Authorize* if asked:
   ```sh
   git clone https://github.com/Manikantachittem/moneymanagement && bash moneymanagement/scripts/setup-deploy.sh
   ```
   There is no key or GitHub secret to create. The script uses the project IDs in [`.firebaserc`](.firebaserc). It creates a project that doesn't exist. If one does, it shows what's in it and asks first. If Google says your project quota is used up, put the IDs of projects you no longer need there.
3. **Turn on sign-in** for `dev` and `qa` with the links it prints at the end.

### Good to know

- Create new test accounts on `dev` and `qa`. Accounts from the real site don't exist there.
- Payment reminders run only for production. On `dev` and `qa` the app says the reminder job isn't set up.
- Change the database rules in `firestore.rules`, not in the Firebase console. The next deploy replaces whatever is in the console.
- To undo a deploy, use *Hosting > Release history > Roll back* in the Firebase console. That restores the site, not the rules.
- To add an environment, add it to `options` in `.github/workflows/deploy.yml`, and its project to `.firebaserc`, and run `scripts/setup-deploy.sh` again.

## Use it as an app on your iPhone

The hosted site is also an installable app, so there is no separate build and no App Store account to set up. It uses the same login and the same data.

1. Open your site in **Safari** on the iPhone.
2. Tap **Share**, then **Add to Home Screen**. If you see **Open as Web App**, leave it on, then tap **Add**.
3. Open **My money** from the Home Screen and sign in.

- The app asks for sign-in each time it starts fresh. Switching away and back normally keeps you signed in, until iOS closes the app.
- Without a connection the app still opens, but signing in and loading your data need the internet. Money data is never stored on the phone by the app's offline copy.
- New deployments reach the app the next time it is opened with a connection.
- The icon and app name are in `public/`; `public/sw.js` handles opening offline (production builds only, not `npm run dev`).

## Moving existing data in

Use *Copy backup* in your old copy of the app and *Restore* here after signing in.
