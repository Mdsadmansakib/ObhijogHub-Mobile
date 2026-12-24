#!/bin/sh
# Prove that the newest backup works: restore it into a temporary database and compare it with
# its files. The real database and files are never touched.
. /deploy/common.sh
newest=$(ls -d /backups/20??-??-??_?????? 2>/dev/null | tail -n 1)
[ -n "$newest" ] || { echo "No backup found"; exit 1; }
name=restore_test_$$
test_url=$(other_database "$name")
folder=$(mktemp -d)
cleanup() {
  psql -q "$URL" -c "DROP DATABASE IF EXISTS $name" >/dev/null
  rm -rf "$folder"
}
trap cleanup EXIT
set -e
echo "Testing $newest"
(cd "$newest" && sha256sum -c SHA256SUMS)
psql -q "$URL" -c "CREATE DATABASE $name"
pg_restore --no-owner --exit-on-error --dbname="$test_url" "$newest/database.dump"
tar -xf "$newest/files.tar" -C "$folder"
echo "Cases: $(psql -At "$test_url" -c 'SELECT count(*) FROM cases')"
keys=$(psql -At "$test_url" -c "SELECT storage_key FROM evidence UNION ALL SELECT derivative_storage_key FROM evidence WHERE derivative_storage_key IS NOT NULL")
missing=0
for key in $keys; do
  [ -s "$folder/evidence/$key" ] || missing=$((missing + 1))
done
echo "Evidence files missing: $missing"
[ "$missing" -eq 0 ]
echo "Restore test passed"
