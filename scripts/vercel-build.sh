#!/bin/sh
# Vercel build command (vercel.json → buildCommand).
#
# Preview and production builds apply pending migrations to their own Neon branch before the app
# is built, over the direct (non-pooled) DATABASE_URL_UNPOOLED that the Vercel project provides
# for that environment. A deployment only goes live after its build succeeds, so the schema is
# always migrated before the code that needs it serves traffic. Migrations are advisory-locked
# and idempotent (src/lib/server/db/migrate.ts), so concurrent builds are safe, and so is running
# them again after a failed attempt.
#
# `pnpm db:migrate` is tried up to 3 times, MIGRATE_RETRY_WAIT seconds apart (5 by default; the
# tests set 0), and fails the build only if every attempt fails: on 2026-11-29 one dropped
# connection to Neon failed a production deploy of main.
#
# Migration rule: the previous deployment keeps serving while this one builds, so every
# migration must work with the code that is currently live (expand → backfill → contract).
set -eu

MIGRATE_ATTEMPTS=3

case "${VERCEL_ENV:-}" in
	production | preview)
		if [ -z "${DATABASE_URL_UNPOOLED:-}" ]; then
			echo "vercel-build: DATABASE_URL_UNPOOLED is not set for the ${VERCEL_ENV} environment." >&2
			echo "vercel-build: add it in Vercel → Project → Settings → Environment Variables." >&2
			exit 1
		fi
		wait_seconds="${MIGRATE_RETRY_WAIT:-5}"
		attempt=1
		while :; do
			echo "vercel-build: migrating the ${VERCEL_ENV} database (attempt ${attempt} of ${MIGRATE_ATTEMPTS})"
			# Inside an `if`, a failing command does not exit the script under `set -e`.
			if pnpm db:migrate; then
				break
			fi
			if [ "$attempt" -ge "$MIGRATE_ATTEMPTS" ]; then
				echo "vercel-build: db:migrate failed ${MIGRATE_ATTEMPTS} times; failing the build." >&2
				exit 1
			fi
			echo "vercel-build: db:migrate failed (attempt ${attempt} of ${MIGRATE_ATTEMPTS}); retrying in ${wait_seconds}s." >&2
			sleep "$wait_seconds"
			attempt=$((attempt + 1))
		done
		;;
	*)
		echo "vercel-build: VERCEL_ENV=${VERCEL_ENV:-unset}; not migrating"
		;;
esac

pnpm build
