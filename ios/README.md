# iPhone app

The iPhone app is the same offline phone app as Android (`mobile/` + `public/`), inside a small Swift wrapper:

| File | What it does |
| --- | --- |
| `NameChangeHub/WebViewController.swift` | Shows the app in a WKWebView, sends organisations' links to Safari, handles alerts, and gives the page `window.HubBridge` (same methods as Android's `AndroidBridge`) |
| `NameChangeHub/AppFiles.swift` | Serves the bundled `www` folder at `nchub://localhost/`; nothing loads from the internet |
| `NameChangeHub/FaceID.swift` | Face ID / Touch ID unlock: the password sits in the Keychain behind Face ID, this device only, wiped if faces or fingerprints change |
| `NameChangeHub/AppDelegate.swift` | Starts the app, and hides the screen in the app switcher |
| `project.yml` | XcodeGen spec; the `.xcodeproj` is generated, not committed |

The data stays in the app's own storage on the phone, encrypted with her password, exactly as on Android.
Exports and backups open the share sheet (Save to Files, AirDrop, email).

## The one-off purchase

`NameChangeHub/Store.swift` sells one non-consumable, product ID **`app.namechange.hub.full`** (the same ID as Android). In App Store Connect:
accept the Paid Apps agreement with bank and tax details, then create the in-app purchase with that exact ID, a price and a
screenshot, and submit it together with the first version of the app. Until it exists, the app shows the unlock screen without a price.
Test with a Sandbox Apple Account in TestFlight; nothing is charged. What's free and what's locked is in `mobile/plan.js`.

### Free codes

The unlock screen's **Have a code?** button opens Apple's own redeem sheet (iOS 16.3 or later). Apple doesn't allow an app to have its own unlock codes
(guideline 3.1.1), so use **offer codes**: App Store Connect → the in-app purchase → Offer Codes → Create Offer → Free Offer.
A custom code is one word many people can use; one-time codes come in batches of at least 500. Both need the app to be live and the
purchase approved. Before launch, testers use TestFlight, where purchases are free, or sandbox codes.

## Building on GitHub (no Mac needed)

The **Build iPhone app** workflow (`.github/workflows/ios.yml`) runs on pushes that touch the iPhone code and compiles an unsigned build as a check.
Run it by hand (Actions → Build iPhone app → Run workflow), or push a tag like `v2.4.0`, to sign it and upload it to TestFlight.

### One-off setup

1. **Register the app's bundle ID.** developer.apple.com → Certificates, IDs & Profiles → Identifiers → (+) → App IDs → App.
   Bundle ID (explicit): `app.namechange.hub` (or any other; the build reads it from the profile). No extra capabilities are needed.
2. **Create an App Store provisioning profile** for that bundle ID: Profiles → (+) → App Store Connect → pick the App ID →
   pick your existing *Apple Distribution* certificate (the one AllergyBuster uses) → download the `.mobileprovision`.
3. **Create the app in App Store Connect:** Apps → (+) → New App → iOS, name "Name Change Hub", the same bundle ID, any SKU.
4. **Add these repository secrets** (this repo → Settings → Secrets and variables → Actions). Five are the same values as AllergyBuster's;
   GitHub never shows a secret again, so paste them from wherever you kept the originals:

| Secret | Value |
| --- | --- |
| `IOS_DISTRIBUTION_CERTIFICATE_BASE64` | same as AllergyBuster (`base64 -i dist.p12`) |
| `IOS_DISTRIBUTION_CERTIFICATE_PASSWORD` | same as AllergyBuster |
| `IOS_PROVISIONING_PROFILE_BASE64` | **new**: `base64 -i NameChangeHub_AppStore.mobileprovision` (from step 2) |
| `APP_STORE_CONNECT_KEY_ID` | same as AllergyBuster |
| `APP_STORE_CONNECT_ISSUER_ID` | same as AllergyBuster |
| `APP_STORE_CONNECT_API_KEY_BASE64` | same as AllergyBuster (`base64 -i AuthKey_XXXX.p8`) |

The team ID and bundle ID come from the profile, so no `IOS_TEAM_ID` is needed. Lost the `.p12` or `.p8`? Make new ones
(Xcode → Settings → Accounts → Manage Certificates for the certificate; App Store Connect → Users and Access → Integrations → Keys
for the API key) and update AllergyBuster's secrets too.

5. **Run the workflow.** After 10–20 minutes of Apple processing, the build appears in App Store Connect → TestFlight.
   Add yourself as an internal tester and install it with the TestFlight app.

Build numbers are the GitHub run number; the version (2.4) is `MARKETING_VERSION` in `project.yml`.

## Building on a Mac instead

```sh
brew install xcodegen
npm ci && node mobile/build.mjs ios/www
cd ios && xcodegen generate && open NameChangeHub.xcodeproj
```

Pick your team under Signing & Capabilities, then run on a phone or Product → Archive.

## Things to check in TestFlight

- First run: create a checklist, close the app, reopen, unlock. (If the page says it can't create the vault, WebCrypto isn't
  available on the custom `nchub://localhost` origin and the wrapper needs to change.)
- Face ID: turn on after setup, lock, unlock with Face ID.
- Upload a Monzo or NatWest CSV from Files.
- Save a backup: the share sheet opens; Save to Files.
- Organisation links open in Safari.
- The app switcher shows a plain purple screen, not the checklist.

## App Store review notes

- Apple can reject apps that are "just a website". This one isn't: it works offline, data stays on the
  device, and it uses Face ID, the share sheet and an in-app purchase. Say so in the review notes, and mention that it downloads
  a signed list of links (data only, no code) about once a day.
- Privacy "nutrition label": Data Not Collected.
- Encryption: `ITSAppUsesNonExemptEncryption` is `false` (only standard encryption to protect the user's own data), so
  TestFlight doesn't ask the export compliance question each time.
- The app is iPhone-only (it runs on iPads in iPhone mode), so only iPhone screenshots are needed.
