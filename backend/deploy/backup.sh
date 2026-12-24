#!/bin/sh
# Every day: one database dump and one archive of the encrypted evidence files.
# "backup.sh once" makes a backup now and stops.
. /deploy/common.sh
umask 077

backup() {
  stamp=$(date -u +%Y-%m-%d_%H%M%S)
  rm -rf /backups/.unfinished
  mkdir -p /backups/.unfinished || return 1
  # The database first: files are written before their record is saved, so none can be missing.
  pg_dump --format=custom --no-owner --file=/backups/.unfinished/database.dump "$URL" || return 1
  tar -cf /backups/.unfinished/files.tar -C /data . || return 1
  (cd /backups/.unfinished && sha256sum database.dump files.tar > SHA256SUMS) || return 1
  mv /backups/.unfinished "/backups/$stamp" || return 1
  echo "Backup $stamp finished"
  # Old copies go only after a new one is complete.
  find /backups -mindepth 1 -maxdepth 1 -type d -name '20??-??-??_??????' \
    -mtime "+${KEEP_DAYS:-14}" -exec rm -rf {} +
}

if [ "$1" = once ]; then
  backup
  exit
fi
while true; do
  today=$(date -u +%Y-%m-%d)
  if ls -d "/backups/${today}"_* >/dev/null 2>&1; then
    sleep 1800
    continue
  fi
  if backup; then
    month=$(date -u +%Y-%m)
    if [ ! -f "/backups/restore-test-$month.txt" ]; then
      sh /deploy/restore-test.sh > "/backups/restore-test-$month.txt" 2>&1 \
        || mv "/backups/restore-test-$month.txt" "/backups/restore-test-$month-FAILED.txt"
    fi
  else
    echo "BACKUP FAILED; trying again in 30 minutes" >&2
    sleep 1800
  fi
done
