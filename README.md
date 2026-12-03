# My money

A private, single-page tracker for credit and debit cards, bank accounts, loans and investments.

- Net worth, asset allocation and amounts owed at a glance
- Upcoming card and loan due dates with "mark paid"
- Credit utilisation per card
- Investment gain/loss
- Backup and restore as JSON text

It stores only the last 4 digits of any card or account and refuses anything that looks like a full number. Never store CVVs, PINs or passwords.

## Running it

Open `index.html` in a browser. Outside the Claude artifact viewer, data is saved in the browser's localStorage. Inside the viewer, it is saved privately per user through the artifact `db` capability.
