#!/usr/bin/env bash
# Update a deployed copy: pull the latest code, rebuild (memory-capped so it cannot hurt other
# services on a shared server) and restart. Run as root on the server:  bash /opt/power-automation/deploy/update.sh
# NOTE: restarting stops every running bot, so each user must press "Start Bot" again afterwards.
set -euo pipefail
APP_DIR="${APP_DIR:-/opt/power-automation}"
APP_USER="${APP_USER:-powerauto}"
cd "$APP_DIR"

sudo -u "$APP_USER" git pull --ff-only
sudo -u "$APP_USER" "$APP_DIR/.venv/bin/pip" install -q -r requirements.txt

capped() {
  systemd-run --quiet --wait --pipe --uid="$APP_USER" --working-directory="$APP_DIR/dashboard" \
    -p MemoryMax=900M -p MemorySwapMax=0 -p CPUWeight=10 -p Nice=15 \
    -E NODE_OPTIONS=--max-old-space-size=700 -E CI=1 "$@"
}
capped /usr/bin/npm ci --no-audit --no-fund
capped /usr/bin/npm run build

systemctl restart power-automation
sleep 3
systemctl is-active power-automation
echo "Updated. Users must press Start Bot again."
