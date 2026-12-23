# Payment reminders

Sends one email and one phone notification each morning, from 5 days before a card or loan payment is due through the due date. Tapping **Mark paid** in the app stops them for that payment. Credit cards with nothing owed, fixed deposits and sample data are left out.

GitHub Actions runs the job (`.github/workflows/reminders.yml`) shortly after 8 AM US Central and tries again each hour until 1 PM in case GitHub skips a run. You still get each reminder only once a day. It needs no paid Firebase plan.

## Setup (once)

1. **Publish the database rules and the site** from this version: `npm run build`, then `firebase deploy`.
2. **Merge to `main`.** GitHub only runs schedules from the main branch.
3. **Make a key that can only use the database.** [Create a service account](https://console.cloud.google.com/iam-admin/serviceaccounts/create?project=moneymanagement-233c1) named `reminders` with the role **Cloud Datastore User**. Open it, then *Keys > Add key > Create new key > JSON*. A file downloads.
4. **Make a Gmail app password** at <https://myaccount.google.com/apppasswords>. Your Google account needs 2-Step Verification turned on.
5. **[Add these secrets](https://github.com/Manikantachittem/moneymanagement/settings/secrets/actions)** in GitHub:

   | Name | Value |
   | --- | --- |
   | `FIREBASE_SERVICE_ACCOUNT` | Everything inside the downloaded JSON file |
   | `GMAIL_USER` | The Gmail address that sends the reminders |
   | `GMAIL_APP_PASSWORD` | The 16-letter app password |
   | `REMINDER_EMAILS` | Optional. Sign-in addresses allowed to get emails, separated by commas. Without it, only `GMAIL_USER` gets them |

   Delete the JSON file afterwards. Never commit these or paste them in a chat.
6. **Run it once:** [Payment reminders](https://github.com/Manikantachittem/moneymanagement/actions/workflows/reminders.yml) > *Run workflow*. A test email arrives if you have signed in to the new version at least once.
7. **Turn on notifications on the iPhone:** open My money from the Home Screen, sign in, tap the round button at the top right, then *Notifications on this device > Turn on*. Run the workflow again to get a test notification.

## Good to know

- This repository is public, so GitHub turns the schedule off after 60 days without any activity in it. Turn it back on from the workflow's page, or make the repository private.
- The job's logs are public too. They show only counts, never names, amounts or email addresses.
- Email goes only to the addresses you allow, because anyone can sign up on the site.

Run the tests with `npm ci && npm test` in this folder.
