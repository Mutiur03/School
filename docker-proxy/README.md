# Caddy reverse proxy

Terminates HTTPS (automatic Let's Encrypt certificates) and forwards to the API container
(`school_backend`) over the shared `proxy-nw` network. No Docker socket is mounted.

```bash
cp .env.example .env     # set ACME_EMAIL, API_HOST, API_UPSTREAM
docker compose up -d
```

Config is in [Caddyfile](Caddyfile): 200 MB upload limit, Cloudflare ranges trusted so
`X-Forwarded-For` keeps the "client, cloudflare" chain (the server's `TRUST_PROXY=2`).

## Deploy

The server deploy workflow (`.github/workflows/deploy-server.yml`) does everything: removes the old
`nginx-proxy` containers if present, then runs `docker compose up -d` here before swapping the API.
The only manual step is creating `docker-proxy/.env` once on the server (`ACME_EMAIL`, `API_HOST`,
`API_UPSTREAM`); the deploy fails with a message if it is missing.

First run: Caddy requests new certificates (nginx's are not reused), so DNS must point at the server
and port 80 must be open. Old volumes (`certs`, `vhost`, `html`, `acme`) can be removed later.

Check: `curl -I https://<API_HOST>/api/health`.

## Grafana on its own domain

1. DNS: point a hostname (e.g. `grafanasms.mutiurrahman.com`) at the server (Cloudflare proxied is fine).
2. `docker-proxy/.env`: `GRAFANA_HOST=grafanasms.mutiurrahman.com`, then `docker compose up -d` here.
3. `apps/server/.env.lbp`: `GRAFANA_ROOT_URL=https://grafanasms.mutiurrahman.com` and a strong
   `GRAFANA_ADMIN_PASSWORD` (Grafana is then on the internet; the default `admin` is not acceptable).

Grafana joins `proxy-nw` (observability/docker-compose.yml) and Caddy proxies to `grafana:3000`.
With `GRAFANA_HOST` empty nothing is exposed and the SSH tunnel still works.
