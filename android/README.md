# Android app: everything on the phone

The whole Name Change Hub runs inside the app: checklist, links, letters, bank-statement analysis and the database. Nothing is stored on a server or sent anywhere.

- **Private by design:** the database is encrypted with her password (PBKDF2 → AES-256-GCM) and kept in the app's private storage. The app blocks every network request except its own bundled files. Links to banks, GOV.UK etc. open in the phone's browser. Android cloud backup is switched off for this app, and screenshots / the recent-apps preview are blocked.
- **Sign in:** on first launch she chooses a password (8+ characters). The app asks for it again after a restart or 15 minutes in the background.
- **Forgotten password = data can't be opened.** There is no reset. She can make an encrypted **backup** in Settings → Data (saved to Downloads; copy it to Google Drive or email it to herself) and restore it on a new phone with the same password.
- **Not in the phone app:** email scanning, Open Banking (Plaid), emailed digests and AI features. Those need a server. Bank CSV upload, the common list, letters, follow-up dates and the calendar export all work.

Needs Android 10 or newer.

## Get the APK
- **From GitHub:** repo → **Actions → Build Android APK → Run workflow**, then download `name-change-hub-apk` from the finished run.
- **Build it yourself:** Node 22, JDK 17+ and the Android SDK (platform 34): `npm ci && npm run build:android` → `android/app/build/outputs/apk/release/app-release.apk`.

## Install
1. Copy the APK to her phone (e.g. email it, or Google Drive) and tap it.
2. Android asks to allow installs from that app (Files, Gmail, Drive…): allow it, then install.
3. Open **Name Change Hub**, choose a password and fill in the details.

**Updates:** install the new APK over the top. Data is kept as long as it's signed with the same key. The build uses a standard debug key, so builds from different computers have different keys. If Android refuses the update, make a backup first, uninstall, install the new one and restore the backup.

## How it's built
`mobile/build.mjs` bundles the same code the server uses (`src/tasks.js`, `src/catalog.js`, `src/discovery/bank.js`, …) with `mobile/main.js`, which answers the app's `/api/*` calls locally using SQLite compiled to WebAssembly (sql.js). The result goes into `android/app/src/main/assets/www`, which the app serves to its WebView from a private in-app address.
