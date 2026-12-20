# Deploying Matchweek

One container on one host. The app listens on `127.0.0.1:3000` only; a TLS-terminating
reverse proxy in front of it is the single way in. The reference setup uses Tailscale Funnel.

1. Copy the repository to the host and create `deploy/.env` (mode 600):

   ```
   HEVY_CLIENT_ID=...
   HEVY_CLIENT_SECRET=...
   ORIGIN=https://your-host.example
   APP_ORIGIN=https://your-host.example
   HEVY_REDIRECT_URI=https://your-host.example/auth/callback
   TOKEN_ENC_KEY=<openssl rand -base64 32>
   SESSION_SECRET=<openssl rand -base64 32>
   ```

2. Start it: `docker compose -f deploy/compose.yml up -d --build`
3. Publish it through the proxy, for example: `tailscale funnel --bg --https=8443 http://127.0.0.1:3000`
4. Check from outside that only the proxy port answers, and that `/healthz` returns `ok`.
5. Backups: add `deploy/backup.sh` to the user crontab. Backups are encrypted; note that losing
   `TOKEN_ENC_KEY` makes stored Hevy tokens unreadable (users simply reconnect).

The container runs as an unprivileged user, with a read-only filesystem, all capabilities dropped
and `no-new-privileges`. Its only writable paths are the `/data` volume and a small `/tmp`.
