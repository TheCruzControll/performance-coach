#!/usr/bin/env bash
# Restore an encrypted backup produced by .github/workflows/backup.yml.
#
#   BACKUP_PASSPHRASE=... scripts/restore-backup.sh <coach-*.dump.gpg> <target-database-url> [--yes]
#
# - Reads the target first, before the backup or the passphrase, where pg would connect
#   (scripts/backup/pg-restore-target.ts, through the backup commands' databaseTarget), and
#   refuses: a URL whose own host is not that host; a query parameter other than sslmode and
#   channel_binding; several hosts; --yes unless the target is a scratch database (scratch_*,
#   restore_*, drill_* or *_test) on this machine (localhost, 127.0.0.1, ::1 or a Unix socket).
# - Without --yes, asks for <database>@<host> to be typed back, or `overwrite <database>@<host>`
#   for a database not named as scratch (such as neondb on a new Neon branch).
# - Verifies the .sha256 file when present, decrypts with gpg (AES-256, symmetric) into a
#   private temp dir, validates the archive, then runs pg_restore in a single transaction
#   (--clean --if-exists: objects in the backup are dropped and recreated in the target). pg_restore
#   gets every PG* variable cleared and the resolved host, port, user and database as flags, so
#   libpq (hostaddr, service, PGHOSTADDR, PGSERVICE) cannot connect anywhere else.
# - Restore into a NEW Neon branch (or a scratch local database) first, verify, then promote.
#   Use a direct (non-pooled) connection string for the target.
# - Never prints the passphrase or password.
# - Then re-applies the runtime role's grants (scripts/db-grants.ts), which `--no-privileges` drops.
set -euo pipefail

usage() {
  echo "usage: BACKUP_PASSPHRASE=... $0 <backup.dump.gpg> <target-database-url> [--yes]" >&2
  exit 2
}

[[ $# -ge 2 && $# -le 3 ]] || usage
backup="$1"
target="$2"
confirm="${3:-}"
[[ -z "$confirm" || "$confirm" == "--yes" ]] || usage
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

for tool in gpg pg_restore node; do
  command -v "$tool" >/dev/null 2>&1 || { echo "restore: '$tool' is required" >&2; exit 1; }
done
[[ -f "$backup" ]] || { echo "restore: no such file: $backup" >&2; exit 1; }

# Backups are written by pg_dump 18 (backup.yml PG_CLIENT_VERSION); older pg_restore
# versions refuse newer archive formats.
MIN_PG_RESTORE=18
pg_major=$(pg_restore --version | sed -E 's/[^0-9]*([0-9]+).*/\1/')
if [[ -z "$pg_major" || "$pg_major" -lt "$MIN_PG_RESTORE" ]]; then
  echo "restore: pg_restore ${MIN_PG_RESTORE}+ is required (found: $(pg_restore --version))." >&2
  echo "restore: install the PostgreSQL ${MIN_PG_RESTORE} client tools (Debian/Ubuntu: PGDG postgresql-client-${MIN_PG_RESTORE})." >&2
  exit 1
fi

workdir=$(mktemp -d)
chmod 700 "$workdir"
trap 'rm -rf "$workdir"' EXIT
umask 077

# The target, read where pg connects, before anything else is read or asked. The helper prints
# its refusal itself; its fields are NUL-separated, in the order of FIELDS in pg-restore-target.ts.
if ! RESTORE_TARGET_URL="$target" node "$repo_root/scripts/backup/pg-restore-target.ts" > "$workdir/target"; then
  exit 2
fi
fields=()
while IFS= read -r -d '' field; do fields+=("$field"); done < "$workdir/target"
rm -f "$workdir/target"
[[ ${#fields[@]} -eq 10 ]] || { echo "restore: could not read the target" >&2; exit 1; }
db_host="${fields[0]}"
db_port="${fields[1]}"
db_name="${fields[2]}"
db_user="${fields[3]}"
db_password="${fields[4]}"
db_sslmode="${fields[5]}"
db_channel_binding="${fields[6]}"
db_local="${fields[7]}"
db_scratch="${fields[8]}"
phrase="${fields[9]}"

if [[ "$confirm" == "--yes" && "$db_local" != "yes" ]]; then
  echo "restore: refusing --yes for $db_host: it works only for a target on this machine (localhost, 127.0.0.1, ::1 or a Unix socket). Type the confirmation instead." >&2
  exit 2
fi
if [[ "$confirm" == "--yes" && "$db_scratch" != "yes" ]]; then
  echo "restore: refusing --yes for $db_name: it works only for a scratch database (scratch_*, restore_*, drill_* or *_test). Type the confirmation instead." >&2
  exit 2
fi

redacted=$(printf '%s' "$target" | sed -E 's#(://[^:/@]+):[^@]*@#\1:***@#')

if [[ -f "$backup.sha256" ]]; then
  (cd "$(dirname "$backup")" && sha256sum --check --status "$(basename "$backup").sha256") \
    || { echo "restore: checksum mismatch for $backup" >&2; exit 1; }
  echo "restore: checksum OK"
fi

if [[ -z "${BACKUP_PASSPHRASE:-}" ]]; then
  read -rsp "Backup passphrase: " BACKUP_PASSPHRASE
  echo
fi

if [[ "$confirm" != "--yes" ]]; then
  echo "restore: this will DROP and recreate the backed-up objects in database $db_name on $db_host, port $db_port ($redacted)"
  if [[ "$db_scratch" != "yes" ]]; then
    echo "restore: $db_name is not a scratch database (scratch_*, restore_*, drill_* or *_test): restore into a new, empty one unless you mean to overwrite this one."
  fi
  printf 'Type %s to continue: ' "$phrase"
  answer=""
  read -r answer || true
  if [[ "$answer" != "$phrase" ]]; then
    echo "restore: confirmation did not match; nothing was restored." >&2
    exit 2
  fi
fi

printf '%s' "$BACKUP_PASSPHRASE" > "$workdir/passphrase"

gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$workdir/passphrase" \
  --decrypt --output "$workdir/backup.dump" "$backup"
rm -f "$workdir/passphrase"

entries=$(pg_restore --list "$workdir/backup.dump" | grep -cv '^;' || true)
echo "restore: archive OK ($entries entries); restoring into database $db_name on $db_host, port $db_port"

# libpq reads settings node-postgres ignores (PGHOSTADDR, PGSERVICE, a service file): every PG*
# variable is cleared for pg_restore, which gets only the target confirmed above.
connection=(--host="$db_host" --port="$db_port" --dbname="$db_name")
if [[ -n "$db_user" ]]; then connection+=(--username="$db_user"); fi
(
  for name in "${!PG@}"; do unset "$name"; done
  if [[ -n "$db_password" ]]; then export PGPASSWORD="$db_password"; fi
  if [[ -n "$db_sslmode" ]]; then export PGSSLMODE="$db_sslmode"; fi
  if [[ -n "$db_channel_binding" ]]; then export PGCHANNELBINDING="$db_channel_binding"; fi
  exec pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction --exit-on-error \
    "${connection[@]}" "$workdir/backup.dump"
)

echo "restore: re-applying the runtime role's grants (--no-privileges dropped them)"
if ! (cd "$repo_root" && node scripts/db-grants.ts "$target"); then
  echo 'restore finished but grants failed; run: pnpm db:grants "<url>"' >&2
  exit 1
fi

echo "restore: done"
