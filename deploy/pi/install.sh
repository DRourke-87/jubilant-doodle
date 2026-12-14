#!/usr/bin/env bash
# Install (or update) Name Change Hub on a Raspberry Pi 3/4 running Raspberry Pi OS / Debian / Ubuntu.
# Run from the repo folder:  sudo ./deploy/pi/install.sh
# Safe to re-run: it updates the code and keeps your data and settings.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Run with sudo: sudo $0"; exit 1; }

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP=/opt/name-change-hub
NODE_DIR=/opt/node22
DATA=/var/lib/name-change-hub
ENVFILE=/etc/name-change-hub.env
USER_NAME=namechange

case "$(uname -m)" in
  aarch64|arm64) ARCH=arm64 ;;
  armv7l|armv6l) ARCH=armv7l ;;
  x86_64) ARCH=x64 ;;
  *) echo "Unsupported CPU: $(uname -m)"; exit 1 ;;
esac

echo "==> Installing Node.js 22 ($ARCH) from nodejs.org"
if ! "$NODE_DIR/bin/node" -v 2>/dev/null | grep -q '^v22\.'; then
  apt-get update -qq && apt-get install -y -qq curl xz-utils ca-certificates >/dev/null
  BASE=https://nodejs.org/dist/latest-v22.x
  TMP="$(mktemp -d)"
  curl -fsSL "$BASE/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt"
  FILE="$(grep -o "node-v22[0-9.]*-linux-$ARCH\.tar\.xz" "$TMP/SHASUMS256.txt" | head -1)"
  [ -n "$FILE" ] || { echo "Could not find a Node 22 build for $ARCH"; exit 1; }
  curl -fsSL "$BASE/$FILE" -o "$TMP/$FILE"
  (cd "$TMP" && grep " $FILE\$" SHASUMS256.txt | sha256sum -c -)
  rm -rf "$NODE_DIR" && mkdir -p "$NODE_DIR"
  tar -xJf "$TMP/$FILE" -C "$NODE_DIR" --strip-components=1
  rm -rf "$TMP"
fi
"$NODE_DIR/bin/node" -v

echo "==> Installing the app into $APP"
id "$USER_NAME" >/dev/null 2>&1 || useradd --system --home "$DATA" --shell /usr/sbin/nologin "$USER_NAME"
mkdir -p "$APP" "$DATA"
cp -r "$REPO/src" "$REPO/public" "$REPO/package.json" "$REPO/package-lock.json" "$APP/"
(cd "$APP" && PATH="$NODE_DIR/bin:$PATH" npm ci --omit=dev --no-audit --no-fund)
chown -R root:root "$APP"
chown -R "$USER_NAME:$USER_NAME" "$DATA"
chmod 700 "$DATA"

echo "==> Settings in $ENVFILE"
if [ ! -f "$ENVFILE" ]; then
  SECRET="$("$NODE_DIR/bin/node" -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
  cat > "$ENVFILE" <<ENV
NODE_ENV=production
NODE_NO_WARNINGS=1
PORT=3000
# 127.0.0.1 = only reachable through Tailscale Serve (recommended).
# Use 0.0.0.0 to open it to your home Wi-Fi/LAN over plain http instead.
HOST=127.0.0.1
TRUST_PROXY=loopback
# The address you will type in the browser. Change after setting up Tailscale (see deploy/pi/README.md).
BASE_URL=http://localhost:3000
DATA_DIR=$DATA
APP_SECRET=$SECRET
ENV
  chmod 600 "$ENVFILE"
  echo "Created. Keep a copy of APP_SECRET somewhere safe: it encrypts stored tokens."
else
  echo "Kept your existing settings."
fi

echo "==> Starting the service"
cp "$REPO/deploy/pi/name-change-hub.service" /etc/systemd/system/name-change-hub.service
systemctl daemon-reload
systemctl enable name-change-hub >/dev/null 2>&1
systemctl restart name-change-hub
sleep 2
systemctl is-active --quiet name-change-hub && echo "Running." || { journalctl -u name-change-hub -n 30 --no-pager; exit 1; }

echo
echo "Done. Next: follow deploy/pi/README.md step 3 (Tailscale) to reach it from your phone."
