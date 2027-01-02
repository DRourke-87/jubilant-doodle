# Links and tips: the central list

`catalog.json` here is the list every installed app downloads (about once a day, and when she taps
**Settings → Links and tips → Check now**). It holds the checklist items, organisations, direct links and tips.
Apps only accept it if it's signed with the catalog signing key, so nobody else can push links to them.

Cloudflare serves it, from the same free project as the website. The address is fixed in three places, all the same:
`https://name-change-hub.tarnlabs.workers.dev/app/bdd1be2813a2aa44/catalog.json`
(`src/catalog-format.js`, `MainActivity.java`, `WebViewController.swift`). `SITE` in `public/app.js` holds the website's address.
`test/hosting.test.js` fails if they drift apart.

**Once the app is on sale, keep this address working for good.** Installed apps only look here. To move to another
address (for example your own domain), add the new one in Cloudflare, release an app update that uses it, and leave the
old one switched on. Changing the Worker's name or the account's workers.dev subdomain turns the old address off.

The repository can be private: nothing the apps use comes from GitHub. The list is unlinked and hidden from search
engines, but it isn't secret, because the apps have to be able to fetch it without signing in.

## How Cloudflare publishes it

Every push to the default branch makes Cloudflare run `wrangler.jsonc`: `scripts/build-site.mjs` copies `docs/` (the website)
and this list into `dist-site/`, and only that folder goes online. A list with a bad signature stops the publish.
`npm run check-live` checks that the live list and pages work.

## Fixing a link or tip

1. Edit `src/catalog.js` (the `LINKS` table for organisations, the `UK` / `US` lists for checklist items).
2. Publish:
   - **On GitHub:** if the `CATALOG_SIGNING_KEY` secret is set, pushing the edit is enough. The **Publish links and tips**
     workflow signs it, commits `catalog.json`, and checks that Cloudflare has put it live. You can even edit `src/catalog.js` in the browser on github.com.
   - **On your computer:** `npm run catalog:publish -- --key /path/to/catalog-signing-key.pem`, then commit and push
     `catalog/catalog.json` and `src/catalog-version.js`.
3. Apps pick it up within a day.

What an update changes on her phone, and what it never touches:

| Changes | Never touched |
| --- | --- |
| Links, how-to text, documents needed, costs, order of steps | Status, notes, dates, references, skip reasons |
| Tips and links for organisations she added from the list or Discover | Any title, organisation, link or how-to text she edited herself |
| New standard items appear in **Discover** for her to add or dismiss | Items she deleted (they aren't offered again) |

An older list never replaces a newer one, and a list that fails the signature or validation check (for example a
link that isn't `https://`) is ignored, so the app keeps what it had.

## The signing key

- `catalog-signing-key.pem` is the private key. **Never commit it.** Keep it with your Play upload key, in a password manager.
- To publish from GitHub, add its whole contents as the repository secret `CATALOG_SIGNING_KEY`.
- The matching public key is built into the apps (`CATALOG_PUBLIC_KEY` in `src/catalog-format.js`).
- If you lose it: make a new pair, put the new public key in `src/catalog-format.js`, and release app updates.
  Installed apps keep their current list until they update.
- If it leaks: do the same straight away, as anyone with it could sign a list of fake links.

## Checking the links

`npm run check-links` tests every link. The **Check links** workflow runs it every quarter (2 Jan, Apr, Jul, Oct)
and fails, so GitHub emails you, if any page is gone. Its summary lists dead links, links that now redirect elsewhere,
and the few sites that refuse automated checks (open those by hand now and then).

## Reports from users

Each item from the list has a "Link or tip out of date? Report it" link. It opens the website's help page
(`docs/support/index.html`), which starts an email with the item and link filled in. "Get help" in Settings opens the same page.
To change the support address, edit it there (and on the home page, `docs/index.html`); no app update is needed.
