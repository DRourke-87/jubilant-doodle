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

**Direct links to each organisation's name-change page.** Researched in December 2026:
- GOV.UK services (passport, DVLA, HMRC, Land Registry, student loans, deed poll), plus GHIC and ESTA.
- The main banks and card providers: Barclays, HSBC, Lloyds, Halifax, NatWest, Nationwide, Santander, Monzo, Starling, Amex and others.
- Pension providers, insurers, phone and broadband providers, NS&I and TV Licensing.
- Where we have it, each item says what that organisation needs (for example: "post form D1 with the *original* certificate").
- **Add from common list** (on the Checklist page) lets you tick off everywhere you have an account, and adds each one with its link.
- Every item also has a "Find their name-change page" search button, for organisations without a known link.

**Discover: finding accounts automatically.**
- **Hotmail / Outlook.com / Live:** "Sign in with Microsoft" (read-only, via Microsoft Graph). Microsoft no longer lets personal accounts use IMAP with a password or app password. This needs a one-off setup; see *Connecting Hotmail* below.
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

## Android app (no server needed)

The whole site can also run on one phone as an Android app, with the database kept on the device and encrypted with her password. See [android/README.md](android/README.md). It skips the server-only features (email scanning, Open Banking, emailed digests and AI).

## Public landing page

`docs/` is the app's public website: plain HTML and CSS, no build step. GitHub Pages serves it at https://drourke-87.github.io/jubilant-doodle/ (repo **Settings → Pages → Deploy from a branch**, default branch, `/docs`). It holds no app code or personal data, and it doesn't affect `catalog/catalog.json`, which apps download from a different address.

## Deploy it privately

> **Not GitHub Pages.** Pages only serves static files, so it can't run the login, database, email scanning or reminders. Pages sites are also always public. Host it on a server or app platform as below. Keep personal data out of this repository: it lives only in the server's `DATA_DIR`.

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
| Email scan (Gmail, iCloud, Yahoo) | Nothing to configure. Each user enters their mailbox and an **app password**. Gmail needs 2-Step Verification, then an app password from myaccount.google.com/apppasswords. |
| Hotmail / Outlook.com | One-off Microsoft app registration; see *Connecting Hotmail* below. |
| Open Banking | Create a Plaid account at dashboard.plaid.com and set `PLAID_CLIENT_ID`, `PLAID_SECRET` and `PLAID_ENV` (`sandbox` to test with fake banks, `production` for real ones; production requires Plaid approval). |
| AI classification / drafting | Set `ANTHROPIC_API_KEY`, then tick the AI option in **Settings**. The AI only ever sees sender domains, subject lines or payee names. |
| Email digests | Set the `SMTP_*` variables (any SMTP provider, e.g. a Gmail app password with `smtp.gmail.com:587`). Then choose daily or weekly in Settings. |

## Connecting Hotmail

> Email scanning is **switched off by default**. Set `EMAIL_SCAN=on` to show it on the Discover page. Without it, the bank statement upload and the common list still find and add everything.

Microsoft blocks password and app-password sign-in over IMAP for Hotmail/Outlook.com. Instead, the site asks you to "Sign in with Microsoft" and requests read-only access to mail. For that to work, your copy of the site must be registered with Microsoft once. This takes about 10 minutes and costs nothing.

1. Go to **entra.microsoft.com** (or portal.azure.com), open **App registrations** and choose **New registration**. If your personal Microsoft account has no directory yet, Microsoft will ask you to create a free Azure account first. It may ask for a card to verify your identity, but app registrations are not charged for.
2. Fill in the registration:
   - **Name:** Name Change Hub
   - **Supported account types:** Personal Microsoft accounts only
   - **Redirect URI:** platform **Web**, value `https://YOUR-DOMAIN/api/oauth/microsoft/callback`. For local testing, `http://localhost:3000/api/oauth/microsoft/callback` also works. The exact value is in `.env.example`.
3. Under **Certificates & secrets**, choose **New client secret** and copy its **Value**.
4. Under **API permissions**, choose **Add a permission → Microsoft Graph → Delegated** and add `Mail.Read`, `User.Read` and `offline_access`.
5. In `.env`, set `MS_CLIENT_ID` (the "Application (client) ID" on the app's Overview page) and `MS_CLIENT_SECRET`. Then restart the site.
6. On the Discover page, click **Sign in with Microsoft** and sign in with the Hotmail account. The first scan starts automatically. While the account stays connected, it's re-checked weekly for new accounts and for "your details have been updated" confirmation emails.

The site reads only each email's sender, subject and date. The Microsoft refresh token is stored encrypted, and **Disconnect** removes it. You can also revoke access at any time from account.microsoft.com → Privacy → Apps and services.

## Project layout

```
src/server.js            Express app, API routes, security headers
src/auth.js              Password hashing, sessions, encryption, login throttling
src/db.js                SQLite (node:sqlite) schema and helpers
src/catalog.js           UK/US checklists and the organisation directory
src/tasks.js             Task model, status rules, progress summary
src/automation.js        Letters, calendar feed, digest emails, scheduler
src/ai.js                Optional Claude classification / letter drafting
src/discovery/email.js   IMAP header scan, sender analysis + confirmation detection
src/discovery/microsoft.js Hotmail/Outlook.com via Microsoft Graph (OAuth + PKCE)
src/discovery/bank.js    CSV statement analysis + Plaid Open Banking
src/discovery/suggest.js Suggestion de-duplication, accept/dismiss
public/                  Single-page front end (no build step)
test/                    node:test unit tests
```

To add an organisation the scanner should recognise, add one line to `DIRECTORY` in `src/catalog.js`.
