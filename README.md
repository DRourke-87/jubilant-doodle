# Name Change Hub

A private, password-protected website that walks someone through changing their surname after marriage. It puts the most critical items first, finds every organisation that still has the old name, and tracks each one until it's confirmed.

## What it does

**A checklist sorted by urgency.** Setup loads a standard UK or US checklist in four tiers: *Do first → Important → Soon → When you get a chance*.
- UK order: certified certificate copies, check travel bookings, passport, DVLA licence (a legal requirement), car insurance, main bank, employer. Then HMRC, electoral roll, GP, pensions, council tax, and so on.
- US order: the SSA comes first, then DMV/REAL ID, passport, payroll, banks, and so on.
- Each item has plain-English instructions, links to the official pages, the documents needed and the cost.
- Some items depend on others. For example, the passport comes after checking travel and getting certificate copies. Those items show "After: …" and are held back from *Do next* until the earlier step is done.

**Tracking each item to completion.** Every item has a status: *To do → In progress → Submitted (waiting) → Done*, or *Skipped* with a reason.
- Marking an item submitted sets a follow-up date automatically (14 days by default). When the date passes, the item shows up under *Time to chase*.
- Each item has fields for a reference number, contact details and notes, plus a full history of who changed what and when.
- Items can be skipped when they don't apply (with a reason), restored later, or added by hand.

**Discover: finding accounts automatically.**
- **Email scan (IMAP):** Gmail, iCloud, Yahoo or any IMAP server, using an app password. It reads only sender addresses and subject lines, never message contents. It recognises about 145 UK/US organisations: banks, pensions, insurers, utilities, phone companies, government, travel, shops and subscriptions. Other senders that look like accounts (statements, bills, renewals) are suggested too.
- **Bank statement CSV:** export transactions from any bank and upload them. Direct debits, standing orders and recurring payments are matched to organisations. The file is analysed in memory and never stored.
- **Open Banking (optional, via Plaid):** link a bank read-only. The bank itself and its recurring payments become suggestions.
- Every result lands in a review list where you choose **Add**, **Not needed**, or **Add all to checklist**. Nothing is ever added twice.

**Automation**
- **Spotting confirmations.** When a scan (or the weekly automatic re-scan of a saved mailbox) finds an email like "your details have been updated" from an organisation you're waiting on, that item is flagged *Possible confirmation*.
- **Letters and emails.** The site writes a name-change email or posted letter for each organisation, filled in with your details. It can be copied, opened in your email app, or printed.
- **Calendar.** A `.ics` file of every follow-up date, with alerts, that you can add to your calendar.
- **Email digest.** An optional daily or weekly email to both of you: progress, what to chase, likely confirmations and what to do next.
- **AI (optional, Claude).** Sorts unknown senders and payees into real accounts vs. marketing or one-off purchases, and drafts letters. It is off by default and has to be turned on in Settings.

**Private and secure**
- No public sign-up: the first visitor creates the owner account, and further logins (e.g. your spouse) are added from Settings.
- Passwords are hashed with scrypt. Sessions use HttpOnly cookies. Repeated failed logins are throttled.
- Other protections: CSRF checks, a strict Content-Security-Policy, and `noindex` so search engines don't list the site.
- Saved mailbox passwords and bank tokens are encrypted with AES-256-GCM.
- All data stays in one SQLite file on your own server.

## Run it locally

Requires Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env      # optional locally
npm start                 # http://localhost:3000
npm test                  # unit tests
```

Open the site and create the first account. Then go to **Settings → People** and add your spouse.

## Deploy it privately

Any small server or app platform works. The simplest option is Docker on a VPS behind a reverse proxy that handles HTTPS.

```bash
cp .env.example .env      # set BASE_URL=https://your-domain, APP_SECRET=$(openssl rand -hex 48)
docker compose up -d --build
```

Then put a reverse proxy in front with HTTPS. For example, a two-line Caddy config:

```
names.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

On Fly.io, Render or Railway: deploy the Dockerfile, attach a persistent volume at `/data`, and set the environment variables from `.env.example`.

**Back up `/data`.** It holds the database, and `.app_secret` if you didn't set `APP_SECRET`.

## Optional integrations

| Feature | How to enable |
|---|---|
| Email scan | Nothing to configure. Each user enters their mailbox and an **app password**. Gmail needs 2-Step Verification, then an app password from myaccount.google.com/apppasswords. Microsoft has turned off password sign-in over IMAP for most personal Outlook/Hotmail accounts; use the CSV import instead. |
| Open Banking | Create a Plaid account at dashboard.plaid.com and set `PLAID_CLIENT_ID`, `PLAID_SECRET` and `PLAID_ENV` (`sandbox` to test with fake banks, `production` for real ones; production requires Plaid approval). |
| AI classification / drafting | Set `ANTHROPIC_API_KEY`, then tick the AI option in **Settings**. The AI only ever sees sender domains, subject lines or payee names. |
| Email digests | Set the `SMTP_*` variables (any SMTP provider, e.g. a Gmail app password with `smtp.gmail.com:587`). Then choose daily or weekly in Settings. |

## Project layout

```
src/server.js            Express app, API routes, security headers
src/auth.js              Password hashing, sessions, encryption, login throttling
src/db.js                SQLite (node:sqlite) schema and helpers
src/catalog.js           UK/US checklists and the organisation directory
src/tasks.js             Task model, status rules, progress summary
src/automation.js        Letters, calendar feed, digest emails, scheduler
src/ai.js                Optional Claude classification / letter drafting
src/discovery/email.js   IMAP header scan + confirmation detection
src/discovery/bank.js    CSV statement analysis + Plaid Open Banking
src/discovery/suggest.js Suggestion de-duplication, accept/dismiss
public/                  Single-page front end (no build step)
test/                    node:test unit tests
```

To add an organisation the scanner should recognise, add one line to `DIRECTORY` in `src/catalog.js`.
