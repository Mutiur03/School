# Observability (Grafana + Loki + Tempo + Prometheus)

| Signal                                                         | Where it comes from                                             | Stored in         | Look at it in Grafana            |
| -------------------------------------------------------------- | --------------------------------------------------------------- | ----------------- | -------------------------------- |
| Every request: status, duration, ids, error message            | `RequestLoggerMiddleware` → winston `logs/access-*.log` → Alloy | Loki (14 d)       | Explore → Loki                   |
| Traces (controller, Prisma, Redis, outgoing HTTP)              | Sentry's OpenTelemetry → OTLP                                   | Tempo (7 d)       | Explore → Tempo                  |
| Metrics (rate, p95 latency per route, 5xx, memory, event loop) | `GET /api/metrics`                                              | Prometheus (30 d) | Dashboards → School → School API |

Each log line carries `request_id` (also the `x-request-id` response header), `trace_id`
(log line → "Open trace" link into Tempo, and span → its log line), `school_id`, `user.id`, `route`.

The five services are part of `apps/server/docker-compose.yml` (`include:`) behind the
`observability` profile, so plain `docker compose up` stays light.

## Production

Add these to the server's env file (`~/School/apps/server/.env.lbp`) once:

```
METRICS_TOKEN=<16+ random chars>                 # Prometheus bearer token for /api/metrics
GRAFANA_ADMIN_PASSWORD=<strong password>         # unset falls back to "admin": always set it
OTEL_EXPORTER_OTLP_ENDPOINT=http://tempo:4318    # unset = no traces to Tempo
```

Deploys do not start the stack: it needs more memory than a 1 GB server has. Start it by hand in
`~/School/apps/server` (it then stays up across deploys and reboots until stopped):

```
export ENV_FILE=.env.lbp
docker compose --env-file "$ENV_FILE" --profile observability up -d grafana prometheus loki tempo alloy
docker compose --env-file "$ENV_FILE" --profile observability stop grafana prometheus loki tempo alloy
```

Prometheus reaches the API as `school_backend:$PORT` and the API sends traces to
`tempo:4318` over the compose network; the only published port is Grafana on 127.0.0.1.

Open Grafana through an SSH tunnel:

```
ssh -L 3030:127.0.0.1:3030 <user>@<server>
# http://localhost:3030   user: admin   password: GRAFANA_ADMIN_PASSWORD
```

Changing `GRAFANA_ADMIN_PASSWORD` later: edit the env file and run the start command again. The container re-applies the password on every start.

## Dev (API on your machine)

Add to `apps/server/.env` (compose reads it automatically):

```
METRICS_TOKEN=any-16+-chars
METRICS_TARGET=host.docker.internal:3001               # your PORT
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
```

```
pnpm obs:up       # starts grafana, prometheus, loki, tempo, alloy (not your DB/Redis)
pnpm dev          # restart the API after editing .env
pnpm obs:down
```

Grafana: <http://localhost:3030>, user `admin`, password `admin` (or `GRAFANA_ADMIN_PASSWORD` if set).

## Server env reference

```
METRICS_TOKEN=...                      # Prometheus bearer token; unset = /api/metrics returns 401
OTEL_EXPORTER_OTLP_ENDPOINT=...        # unset = no traces to Tempo
LOG_BODIES=false                       # optional: metadata only, not even the listed fields and error messages
```

## Queries

```
{app="school-server"} | json | type="request" | status >= 500
{app="school-server"} | json | school_id="12" | url=~"/api/students.*"
{app="school-server"} | json | request_id="<id from the x-request-id header>"
{app="school-server"} | json | duration_ms > 1000
```

Expand a line to see the listed `body` fields and, for a failed request, the error in `response`.

## What is NOT logged / what to know

- Request bodies are not logged, except the fields listed per route in `LOGGED_BODY_FIELDS`
  (`request-logger.middleware.ts`): exams, holidays, class teachers, bulk 4th subject, attendance
  SMS runs. Add a route or field there only if it can never hold personal data.
- Successful responses are never logged. A failed one logs its `message` and the names of the
  refused fields.
- Values under keys that name a credential, a one-time code or personal data (`SENSITIVE_KEY`:
  phone, birth registration, NID, address, email, ...) are replaced with `[REDACTED]`, query
  strings included. `/api/health` and `/api/metrics` are skipped.
- Slow-query logs hold the SQL text without its parameter values.
- `user.name` of the signed-in user and the visitor's IP are logged, so keep Grafana private, keep
  the generated admin password, keep retention short (`loki/loki.yml`).
- Tempo gets every request's trace (`tracesSampleRate: 1` in `src/config/sentry.ts`); Sentry only
  receives 20 % of transactions in production (`beforeSendTransaction`). Logs and metrics cover every request.
- Everything shares the API's server: Loki/Tempo/Prometheus add some RAM and disk use.
- Not included: Postgres/Redis/host exporters (add `postgres_exporter` / `redis_exporter` to
  the Prometheus template if you want DB-side metrics).
