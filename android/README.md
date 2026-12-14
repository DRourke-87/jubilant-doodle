# Android app (sideload)

A small native shell around the website, so it installs as a normal app with its own icon and runs full-screen. It has no data of its own: everything stays on your server. On first launch it asks for the server address (e.g. `https://namehub.tail1234.ts.net`).

It handles: staying logged in, uploading bank CSVs, downloading the calendar/CSV export, opening organisations' websites in the phone's browser, and a "can't reach the server" screen with retry / change address. Needs Android 10 or newer.

## Get the APK
- **From GitHub:** repo → **Actions → Build Android APK → Run workflow**, then download `name-change-hub-apk` from the finished run.
- **Build it yourself:** needs JDK 17+ and the Android SDK (platform 34). `cd android && gradle assembleRelease` → `app/build/outputs/apk/release/app-release.apk`.

## Install
1. Copy the APK to the phone (or open the link on the phone).
2. Open it. Android asks to allow installs from that source (your browser or Files app): allow it.
3. Install, open **Name Change Hub**, enter the server address. If the server is on Tailscale, have the Tailscale app connected first.

To change the address later: Settings → Apps → Name Change Hub → Storage → Clear data.

The APK is signed with a standard debug key. That is fine for personal sideloading, but a later update must be built with the same key to install over the top. Otherwise uninstall first (nothing is lost: the data is on the server).

## No APK needed?
The website is also an installable web app. In Chrome on Android choose **⋮ → Install app** (needs the `https://` address).
