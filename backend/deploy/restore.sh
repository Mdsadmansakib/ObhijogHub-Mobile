#!/bin/sh
# Bring a backup back into an EMPTY database and files volume; the README has the commands.
# It refuses to write over existing cases or files.
. /deploy/common.sh
set -e
folder="/backups/$1"
[ -n "$1" ] && [ -f "$folder/database.dump" ] || { echo "Choose one of:"; ls /backups; exit 1; }
[ -d /restore ] || { echo "Mount the files volume at /restore; see the README"; exit 1; }
(cd "$folder" && sha256sum -c SHA256SUMS)
tables=$(psql -At "$URL" -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
[ "$tables" -eq 0 ] || { echo "The database is not empty. Nothing was changed."; exit 1; }
[ -z "$(find /restore -type f | head -n 1)" ] || { echo "The files volume is not empty. Nothing was changed."; exit 1; }
pg_restore --no-owner --exit-on-error --single-transaction --dbname="$URL" "$folder/database.dump"
tar -xpf "$folder/files.tar" -C /restore
echo "Restored $1. Start the API again: docker compose up -d"
