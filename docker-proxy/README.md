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
