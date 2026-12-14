# Run it on a Raspberry Pi 3 or 4

Works on a Pi 3 or Pi 4 (any RAM size), 32-bit or 64-bit. The installer detects which. Running costs nothing beyond electricity and the data never leaves your home.

To check which Pi you have: `cat /proc/device-tree/model`

## 1. Set up the Pi
1. Use **Raspberry Pi Imager** to write **Raspberry Pi OS Lite** to a microSD card (64-bit if offered). In the imager's settings, set a hostname (e.g. `namehub`), a username/password, your Wi-Fi if not using a cable, and enable SSH.
2. Plug it in, then from your computer: `ssh youruser@namehub.local`

## 2. Install the app
```bash
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/DRourke-87/jubilant-doodle.git
cd jubilant-doodle
git checkout claude/epic-ritchie-htef15      # until it is merged to the main branch
sudo ./deploy/pi/install.sh
```
(If the repo is private, use a GitHub token or copy the folder across with `scp -r` instead.)

It installs Node 22, the app and a service that starts on boot and restarts if it crashes. Settings live in `/etc/name-change-hub.env`; data in `/var/lib/name-change-hub`.

To update later: `git pull` then `sudo ./deploy/pi/install.sh` again. Your data and settings are kept.

## 3. Reach it from your phones: Tailscale (free)
Tailscale makes a private network between your devices. Nothing is opened to the internet.

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```
1. Sign in to Tailscale in the link it prints (use a Google/Microsoft/Apple account).
2. In the Tailscale admin console (login.tailscale.com), open **DNS** and switch on **MagicDNS** and **HTTPS Certificates**.
3. On the Pi: `sudo tailscale serve --bg 3000`
4. `tailscale status` shows the Pi's name, something like `namehub.tail1234.ts.net`. Put the full address in `/etc/name-change-hub.env`:
   ```
   BASE_URL=https://namehub.tail1234.ts.net
   ```
   then `sudo systemctl restart name-change-hub`.
5. Install the Tailscale app on your phone and your wife's phone/laptop. To give her access, either sign in to the same Tailscale account, or invite her from the admin console (**Users → Invite**). Check Tailscale's current free-plan limits.
6. Open the `https://namehub.tail….ts.net` address, create the first login, and add her as the second user in Settings.

Tip: use "Add to Home Screen" in the phone browser so it opens like an app.

### Simpler alternative: home Wi-Fi only
Change `HOST=0.0.0.0` and `BASE_URL=http://namehub.local:3000` in `/etc/name-change-hub.env`, restart, and it works for anything on your home Wi-Fi (not away from home, and without HTTPS).

## 4. Look after it
- **Logs:** `journalctl -u name-change-hub -f`
- **Status:** `systemctl status name-change-hub`
- **Backup:** `sudo ./deploy/pi/backup.sh` (briefly stops the app and saves a dated `.tar.gz` of the data). Copy it somewhere else now and then: SD cards can fail. Keep `APP_SECRET` from `/etc/name-change-hub.env` too.
- **Email digests/reminders:** optional. Add `SMTP_*` settings from `.env.example` to `/etc/name-change-hub.env`.
