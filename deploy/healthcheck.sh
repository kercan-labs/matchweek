#!/bin/sh
# Run from cron every five minutes. Writes one line per failed check; silent when all is well.
# Usage: healthcheck.sh <public-url>...   e.g. healthcheck.sh https://example.ts.net:8443 https://example.com
LOG="${HEALTH_LOG:-$HOME/matchweek-health.log}"
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
curl -fsS -m 10 -o /dev/null http://127.0.0.1:3000/healthz || echo "$(now) app: local health check failed" >> "$LOG"
for url in "$@"; do
	curl -fsS -m 15 -o /dev/null "$url/healthz" || echo "$(now) $url: public health check failed" >> "$LOG"
done
# Keep the log small.
[ -f "$LOG" ] && [ "$(wc -l < "$LOG")" -gt 2000 ] && tail -n 1000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
exit 0
