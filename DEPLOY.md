# Deploying to a Linux server (VPS)

The dashboard (Next.js) starts each user's Python bot itself, so **both live on the same machine**.

## Layout
```
/opt/power-automation/        git clone of this repo (owned by user "powerauto")
├── .env                      bot settings          (copy of .env.example, filled in)
├── .venv/                    Python virtualenv      (python3 -m venv .venv; .venv/bin/pip install -r requirements.txt)
└── dashboard/
    ├── .env.local            dashboard settings    (copy of dashboard/.env.example, filled in)
    └── .next/                production build      (npm ci && npm run build)
/etc/power-automation.env     BIND_HOST=...  PORT=...      (where the dashboard listens)
/etc/systemd/system/power-automation.service                (deploy/power-automation.service)
```

## First-time setup (summary)
1. `useradd --system --create-home --home-dir /opt/power-automation --shell /usr/sbin/nologin powerauto`
2. `git clone <repo> /opt/power-automation` (as `powerauto`), then create the venv and install `requirements.txt`.
3. Create `.env` and `dashboard/.env.local` from the `.example` files (`chmod 600`). Use a fresh random `JWT_SECRET`
   (`openssl rand -hex 32`) and set `TRACKING_BASE_URL` to the public https address (it must never change later).
4. `cd dashboard && npm ci && npm run build`
5. Create `/etc/power-automation.env` (`BIND_HOST`, `PORT`), install the systemd unit, `systemctl enable --now power-automation`.
6. Put a reverse proxy with HTTPS (Caddy/nginx) in front, pointing at `BIND_HOST:PORT`.

## Updating
`bash /opt/power-automation/deploy/update.sh` (pulls, rebuilds with memory limits, restarts).
Restarting stops all running bots: users press **Start Bot** again.

## Good to know
- The server must allow outbound SMTP (Gmail, port 465).
- Keep the database password and `JWT_SECRET` only in the `.env` files on the server, never in git.
