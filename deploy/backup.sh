#!/bin/sh
# Nightly backup of the Matchweek database, encrypted, keeping 14 days.
# Run from the host's user crontab. Needs: docker, openssl, and a key file
# readable only by the owner (create once: `openssl rand -base64 48 > backup.key; chmod 600 backup.key`).
set -eu
cd "$(dirname "$0")"
OUT="${BACKUP_DIR:-$HOME/matchweek-backups}"
KEY="./backup.key"
[ -s "$KEY" ] || { echo "missing $KEY" >&2; exit 1; }
umask 077
mkdir -p "$OUT"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
# A consistent copy made by SQLite itself inside the running container, then streamed out.
docker compose exec -T app node -e "
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATABASE_PATH);
db.exec(\"VACUUM INTO '/tmp/backup.db'\");
process.stdout.write(require('node:fs').readFileSync('/tmp/backup.db'));
require('node:fs').unlinkSync('/tmp/backup.db');
" | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$KEY" -out "$OUT/matchweek-$STAMP.db.enc"
[ -s "$OUT/matchweek-$STAMP.db.enc" ] || { echo "empty backup" >&2; exit 1; }
find "$OUT" -name 'matchweek-*.db.enc' -mtime +14 -delete
