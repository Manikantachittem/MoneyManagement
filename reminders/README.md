# Payment reminders

Sends one email and one phone notification each morning, from 5 days before a card or loan payment is due through the due date. Everyone who uses the app gets reminders for their own payments. Email is on by default, to the confirmed address they registered with, and phone notifications are on once they allow them on their device. Both can be turned off in the app's settings, and each email links there.

It also emails people when a credit card's new bill comes out: on the card's billing date and the next two days, until they enter the bill's balance and minimum due in the app. Recording a payment doesn't count as entering the bill. Payments and bills on the same day go in one email. Cards without a billing date get none of these.

Tapping **Mark paid** in the app stops them for that payment, as long as you paid at least the card's minimum due or the loan's monthly payment. Credit cards with nothing owed or a bill entered with a minimum due of 0, fixed deposits and sample data are left out.

GitHub Actions runs the job (`.github/workflows/reminders.yml`) every hour. Each person gets theirs at the first run after 8 AM in their own time zone, once a day. If GitHub skips a run, the next one catches up, until 9 PM. It needs no paid Firebase plan.

## Setup (once)

1. **Publish the database rules and the site** from this version: `npm run build`, then `firebase deploy`.
2. **Merge to `main`.** GitHub only runs schedules from the main branch.
3. **Make a key with only the access the job needs.** [Create a service account](https://console.cloud.google.com/iam-admin/serviceaccounts/create?project=moneymanagement-233c1) named `reminders` with two roles: **Cloud Datastore User**, to read payments, and **Firebase Authentication Viewer**, to find people who registered but haven't signed in since reminders were added. Without the second role everyone else still gets reminders. Open it, then *Keys > Add key > Create new key > JSON*. A file downloads.
4. **Create a separate Gmail account to send from**, so users don't see your own address. Signed in to that account, turn on 2-Step Verification and make an app password at <https://myaccount.google.com/apppasswords>.
5. **[Add these secrets](https://github.com/Manikantachittem/moneymanagement/settings/secrets/actions)** in GitHub:

   | Name | Value |
   | --- | --- |
   | `FIREBASE_SERVICE_ACCOUNT` | Everything inside the downloaded JSON file |
   | `GMAIL_USER` | The new Gmail address. It only sends; it doesn't decide who gets reminders |
   | `GMAIL_APP_PASSWORD` | The 16-letter app password from that account |
   | `TEST_EMAIL` | The address you sign in to the app with. Test runs go only there |

   Delete the JSON file afterwards. Never commit these or paste them in a chat.
6. **Run it once:** [Payment reminders](https://github.com/Manikantachittem/moneymanagement/actions/workflows/reminders.yml) > *Run workflow*. The test goes only to the `TEST_EMAIL` account, once it has signed in to the app.
7. **Turn on notifications on the iPhone:** open My money from the Home Screen, sign in, tap the round button at the top right, then *Notifications on this device > Turn on*. Run the workflow again to get a test notification.

## Trying it on dev or qa

You can start the job by hand for `dev` or `qa`. It reads that site's own data and sends only to the `TEST_EMAIL` account, whoever else is registered there. You get the real reminders for what is due on that account, at any time of day, or the sample if nothing is due. The hourly schedule is for production only.

It uses the same three Gmail and test secrets as production, so there is nothing to add in GitHub. Setup, once:

1. Open [Google Cloud Shell](https://shell.cloud.google.com/?project=moneymanagement-233c1) with the account that owns the projects and paste:
   ```sh
   rm -rf ~/mm-setup && git clone -b dev https://github.com/Manikantachittem/moneymanagement ~/mm-setup && bash ~/mm-setup/scripts/setup-test-reminders.sh
   ```
   It lets this workflow read and write the `dev` and `qa` databases, with no key to store. It doesn't touch production's data.
2. Sign in on the [dev](https://affable-tangent-466122-f1.web.app) and [qa](https://bubbly-sentinel-467818-e6.web.app) sites with your `TEST_EMAIL` address, once each.

Then open [Payment reminders](https://github.com/Manikantachittem/moneymanagement/actions/workflows/reminders.yml) > *Run workflow*, pick the branch, and pick `dev` or `qa`.

## Good to know

- People who haven't signed in since reminders were added get theirs on US Central time. Signing in switches them to their own time zone.
- This repository is public, so GitHub turns the schedule off after 60 days without any activity in it. Turn it back on from the workflow's page, or make the repository private.
- The job's logs are public too. They show only counts, never names, amounts or email addresses.
- Every email comes from `GMAIL_USER`, so everyone who gets one sees that address.
- The job sends at most 240 emails a day. Gmail allows about 500 and then blocks the account from sending for up to 24 hours, and a new account may be allowed fewer. Emails over the limit wait for the next run, and any still waiting at 9 PM are skipped that day. For more users, switch to an email service.

Run the tests with `npm ci && npm test` in this folder.
