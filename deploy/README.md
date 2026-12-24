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

## A second address through a Cloudflare Tunnel (optional)

The second address serves the public pages; signing in stays on `APP_ORIGIN`, the address registered with Hevy.

1. On your own computer, not on the host: `cloudflared tunnel login`, `cloudflared tunnel create matchweek`,
   `cloudflared tunnel route dns matchweek example.com`. The `cert.pem` this makes can change your
   DNS: never copy it to the host.
2. On the host, create `deploy/tunnel/` (mode 700) with the tunnel's credentials file as
   `credentials.json` (mode 600) and this `config.yml`:

   ```
   tunnel: <tunnel id>
   credentials-file: /etc/cloudflared/credentials.json
   metrics: 127.0.0.1:20241
   ingress:
     - hostname: example.com
       service: http://172.30.0.2:3000
     - service: http_status:404
   ```

3. Add to `deploy/.env`:

   ```
   PUBLIC_ORIGIN=https://example.com
   TUNNEL_PEER=172.30.0.3
   TUNNEL_USER=<uid>:<gid> of the owner of deploy/tunnel
   COMPOSE_PROFILES=tunnel
   ```

4. Check first with `docker compose -f deploy/compose.yml config -q`, then
   `docker compose -f deploy/compose.yml up -d --build`, then `curl http://127.0.0.1:3000/healthz`.

To close the second address, **stop the connector before changing `.env`**. A connector left running
without `TUNNEL_PEER` would look like the host's own proxy, and the whole app would answer there:

1. `docker compose -f deploy/compose.yml --profile tunnel rm -sf tunnel`
2. Remove the four lines from `deploy/.env`.
3. `docker compose -f deploy/compose.yml up -d`

The container runs as an unprivileged user, with a read-only filesystem, all capabilities dropped
and `no-new-privileges`. Its only writable paths are the `/data` volume and a small `/tmp`.
