# Android app: everything on the phone

The whole Name Change Hub runs inside the app: checklist, links, letters, bank-statement analysis and the database. None of her details are stored on a server or sent anywhere.

- **Private by design:** the database is encrypted with her password (PBKDF2 → AES-256-GCM) and kept in the app's private storage. The page can load only its own bundled files. The app itself goes online for just two things: the signed links list and Google Play purchases. Links to banks, GOV.UK etc. open in the phone's browser. Android cloud backup is switched off for this app, and screenshots / the recent-apps preview are blocked.
- **Sign in:** on first launch she chooses a password (8+ characters). The app asks for it again after a restart or 15 minutes in the background.
- **Fingerprint / face unlock:** offered straight after setup, or in Settings. Her password is encrypted with a key in the Android Keystore that only unlocks after a strong biometric match; the password still works as a fallback. It switches itself off if she changes the password, restores a backup or adds a new fingerprint/face to the phone, and she turns it back on in Settings. Anyone whose fingerprint or face is registered on the phone could open the app.
- **Forgotten password = data can't be opened.** There is no reset. She can make an encrypted **backup** in Settings → Data (saved to Downloads; copy it to Google Drive or email it to herself) and restore it on a new phone with the same password.
- **Not in the phone app:** email scanning, Open Banking (Plaid), emailed digests and AI features. Those need a server. Bank CSV upload, the common list, letters, follow-up dates and the calendar export all work.

Needs Android 10 or newer. Targets Android 16 (API 36), as Google Play requires.

## Get the APK
- **From GitHub:** repo → **Actions → Build Android APK → Run workflow**, then download `name-change-hub-apk` from the finished run.
- **Build it yourself:** Node 22, JDK 17+ and the Android SDK (platform 34): `npm ci && npm run build:android` → `android/app/build/outputs/apk/release/app-release.apk`.

## Google Play (internal testing)

Play needs an **AAB** signed with your **upload key**, and every upload needs a higher version number.

**One-off: give GitHub the upload key.** In the repo go to **Settings → Secrets and variables → Actions → New repository secret** and add:

| Name | Value |
|---|---|
| `UPLOAD_KEYSTORE_BASE64` | the keystore file as base64: `base64 -w0 upload-keystore.p12` (macOS: `base64 -i upload-keystore.p12`) |
| `UPLOAD_KEYSTORE_PASSWORD` | the password |
| `UPLOAD_KEY_PASSWORD` | the same password |
| `UPLOAD_KEY_ALIAS` | `upload` |

After that, each run of **Actions → Build Android app** produces `name-change-hub-aab-play-store` (the AAB to upload) and an APK, signed with the upload key. The version code is the run number × 10. Without the secrets the build still runs but Play will reject the AAB.

**In Play Console:** create the app, then **Test and release → Testing → Internal testing → Create new release**. Accept **Play App Signing** (Google keeps the app signing key; yours is only the upload key), upload the AAB, add testers' Google accounts, and share the opt-in link. Play Console lists anything else it needs (store listing, Data safety, content rating, privacy policy). For Data safety: the app itself collects and shares no data; the checklist stays on the device, and Google Play handles the purchase. Privacy policy: https://drourke-87.github.io/jubilant-doodle/privacy/ (`docs/privacy/index.html`).

Keep the keystore file and password safe. If the upload key is lost or leaked, Play Console can reset it (**Setup → App signing**).

Apps installed from Play are signed by Google, so they can't update a sideloaded copy (or the other way round). To switch, save a backup in the app, uninstall, install from Play, then restore the backup.

## The one-off purchase

`Store.java` sells one product, ID **`app.namechange.hub.full`** (the same ID as the iPhone app), through Google Play. In Play Console, set up a
payments profile, upload a build that contains the billing library, then create a **one-time product** with that exact ID and a price, and
activate it. Add your own Google account under **Settings → License testing** to buy it without being charged.
What's free and what's locked is in `mobile/plan.js`.

**Free codes:** the unlock screen's **Have a code?** button opens Google Play's own redeem page. Make the codes in Play Console's promotions
page as one-time-use promo codes for this product: up to 500 a quarter, each used once. Google's reusable custom codes only work for subscriptions.

Checklists created before the app went on sale keep everything unlocked, including after a backup is restored. A new checklist
in a sideloaded copy can't buy the full version, because Google Play only sells to installs it knows about.

## Install
1. Copy the APK to her phone (e.g. email it, or Google Drive) and tap it.
2. Android asks to allow installs from that app (Files, Gmail, Drive…): allow it, then install.
3. Open **Name Change Hub**, choose a password and fill in the details.

**Updates:** install the new APK over the top; data is kept. Android only allows this when the new APK is signed with the same key as the installed one. Builds signed with the upload key (local builds with the key, or GitHub once the secrets are set) all match each other. They don't match the early debug-signed APKs, GitHub builds made without the secrets, or the Play Store version, which Google signs. If Android says the app can't be updated: open the old app → Settings → **Save backup**, uninstall it, install the new APK, then on the first screen tap **Restore a backup**.

## How it's built
`mobile/build.mjs` bundles the same code the server uses (`src/tasks.js`, `src/catalog.js`, `src/discovery/bank.js`, …) with `mobile/main.js`, which answers the app's `/api/*` calls locally using SQLite compiled to WebAssembly (sql.js). The result goes into `android/app/src/main/assets/www`, which the app serves to its WebView from a private in-app address.
