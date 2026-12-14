#!/usr/bin/env bash
# Copy the database to a dated file. Usage: sudo ./deploy/pi/backup.sh [folder]   (default: ~/name-change-backups)
set -euo pipefail
DEST="${1:-${SUDO_USER:+/home/$SUDO_USER}/name-change-backups}"; DEST="${DEST:-$HOME/name-change-backups}"
mkdir -p "$DEST"
systemctl stop name-change-hub
tar -czf "$DEST/name-change-$(date +%F).tar.gz" -C /var/lib name-change-hub
systemctl start name-change-hub
[ -n "${SUDO_USER:-}" ] && chown -R "$SUDO_USER" "$DEST"
echo "Saved to $DEST"
