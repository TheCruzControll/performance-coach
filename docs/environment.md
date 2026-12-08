# Environment variables

All server configuration comes from environment variables, validated at startup by
[`src/lib/server/env.ts`](../src/lib/server/env.ts) (zod). A misconfigured deployment fails fast:
the `init` hook throws one error listing **every** invalid variable. Nothing here is ever sent to
the browser (the module lives under `src/lib/server/`, which SvelteKit refuses to bundle for the
client).

Copy the template for local development:

```sh
cp .env.example .env
```

## Variables

| Variable                 | Required                     | Default                       | Purpose                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------ | ---------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`           | **yes**                      | —                             | Pooled Postgres URL for app traffic. Neon: the `-pooler` host. Must start `postgres(ql)://`. Locally `coach_app`; in production the runtime role `coach_app_prod` once the owner switches it (docs/deployment.md, 'Least-privilege runtime role').                                                                                                                                                        |
| `DATABASE_URL_UNPOOLED`  | migrations / backups         | —                             | Direct (non-pooled) URL. Used by `pnpm db:migrate`, deploy migrations, `pnpm backup:run` and `pg_dump`. Always the owner role: also `pnpm db:grants`. `db:migrate` refuses a runtime-role URL.                                                                                                                                                                                                            |
| `APP_ENV`                | no                           | derived                       | `development` · `test` · `preview` · `production`. Falls back to `VERCEL_ENV`, then `NODE_ENV`; must be `production` (or unset) when `VERCEL_ENV=production`.                                                                                                                                                                                                                                             |
| `VERCEL_ENV`             | no (set by Vercel)           | —                             | Set by Vercel: `production`, `preview` or `development`. Used for `appEnv` after `APP_ENV`. With `production`, `APP_ENV` must be `production` or unset. With it or `VERCEL`, the server is hosted: test routes and `BACKUP_DIR` are refused.                                                                                                                                                              |
| `NODE_ENV`               | no                           | `development`                 | Set by Node and its tools, not by this repo: Vite and Vitest set it when unset. Read by `envSchema`. With neither `APP_ENV` nor `VERCEL_ENV`, it picks `appEnv`: `production`, `test`, else `development`. With no `LOG_LEVEL`, the log threshold is `warn` under `test` and `info` otherwise (`src/lib/server/observability/logger.ts`).                                                                 |
| `VERCEL`                 | no (set by Vercel)           | —                             | Set by Vercel on its deployments, read as a boolean. Hosted (see `VERCEL_ENV`), the server refuses test routes and `BACKUP_DIR`. A build for Vercel refuses both even when this is unset at run time.                                                                                                                                                                                                     |
| `VERCEL_URL`             | no (set by Vercel)           | —                             | Set by Vercel: this deployment's own host, without a scheme. In a preview, `src/lib/server/auth/relying-party.ts` accepts passkeys on this host, on `VERCEL_BRANCH_URL`'s host, or on another `*.vercel.app` host, over HTTPS. Production ignores it: its host is always `coach.nikocruz.com`.                                                                                                            |
| `VERCEL_BRANCH_URL`      | no (set by Vercel)           | —                             | Set by Vercel on Git deployments: the branch alias host, without a scheme. Used with `VERCEL_URL` by `src/lib/server/auth/relying-party.ts`, as described there. Production ignores it.                                                                                                                                                                                                                   |
| `DB_POOL_MAX`            | no                           | `5`                           | Max pg clients per server instance (1–50). Keep small behind Neon's pooler.                                                                                                                                                                                                                                                                                                                               |
| `DB_QUERY_TIMEOUT_MS`    | no                           | `10000`                       | Client-side per-query timeout (pooler-safe; no session `SET`).                                                                                                                                                                                                                                                                                                                                            |
| `LOG_LEVEL`              | no                           | `info`                        | `debug` · `info` · `warn` · `error` · `silent`. Integration tests default to `silent`.                                                                                                                                                                                                                                                                                                                    |
| `ENABLE_TEST_ROUTES`     | no                           | `false`                       | Enables `/api/test-support/*` for automated tests (one mints an owner session without a passkey, for WebKit e2e). **Rejected on any hosted deployment** (`VERCEL` or any `VERCEL_ENV` set), in any build for Vercel, and when `appEnv` is `preview` or `production`; the routes re-check at runtime.                                                                                                      |
| `OWNER_SETUP_TOKEN_HASH` | first-run setup              | —                             | Hex SHA-256 of the one-time owner setup token (`pnpm auth:setup-token`). Unset: `/setup` is a 404. Only the hash is configured, never the token. Useless once setup has completed (setup closes for good); remove it afterwards. See docs/deployment.md.                                                                                                                                                  |
| `LLM_PROVIDER`           | no                           | —                             | Coach model provider (M5): `mock` (deterministic, no key), `anthropic`, or `off` (the owner's kill switch, from the next deploy). Unset: `anthropic` in production once launched (`agent/launch.ts`), `mock` elsewhere. Never stops the server: `mock` in production or a missing key makes the coach unavailable. Every case: "The coach (M5)" below.                                                    |
| `ANTHROPIC_API_KEY`      | real coach, Production only  | —                             | Server-side only, Sensitive; never in Preview or Development. Needed by the real coach (production, or `LLM_PROVIDER=anthropic` elsewhere). Missing: the coach is unavailable (`no_key`) and one warning names the variable, never a value; the server still starts.                                                                                                                                      |
| `CRON_SECRET`            | backup cron, Production only | —                             | What Vercel Cron sends as `Authorization: Bearer <CRON_SECRET>` to `/api/cron/backup`; at least 32 visible ASCII characters. Generate it with `openssl rand -hex 32`; Production only, Sensitive; no other copy is needed (replace a lost one). Unset or too short: the route answers 404. The startup log names it, never its value. See docs/deployment.md → "Set up backups".                          |
| `BACKUP_ENCRYPTION_KEY`  | backups, Production only     | —                             | 32 bytes, base64 or base64url: the AES-256-GCM key every backup is sealed with. From `pnpm backup:keygen`; Production only, Sensitive, and saved in the owner's password manager at the same moment, which holds old keys for 13 months after a rotation. Unset or invalid: backups are off (the cron answers 503), named in the startup log; the server still starts.                                    |
| `BLOB_READ_WRITE_TOKEN`  | backups, Production only     | —                             | Read-write token of the private Blob store `performance-coach-backups`, injected into Production by connecting the store. Wins over `BACKUP_DIR`. The CLI's copy (`pnpm backup:list`, `backup:run --blob`, `backup:restore` of a Blob URL) comes from the store's page in Vercel, because Production values cannot be pulled; enter it per command, never in a committed file or shell history.           |
| `BACKUP_DIR`             | no                           | —                             | A local folder used as the backup store in development and tests, instead of Blob. Invalid on Vercel or in a build for Vercel.                                                                                                                                                                                                                                                                            |
| `COROS_MODE`             | no                           | —                             | Where COROS data comes from (plan/coros-fitness-sync.md): `live` (the COROS MCP), `mock` (a deterministic fake, no network) or `off` (no COROS row on Profile, and the cron does nothing). Unset: `live` in production, `mock` elsewhere.                                                                                                                                                                 |
| `COROS_TOKEN_KEY`        | live COROS, Production only  | —                             | 32 bytes, base64 or base64url (`openssl rand -base64 32`): seals the COROS access and refresh tokens at rest (AES-256-GCM). Production only, Sensitive. Unset or invalid: live COROS is off and Profile says so; the server still starts. Rotating it means reconnecting COROS, nothing else.                                                                                                             |
| `COROS_MCP_URL`          | no                           | `https://mcpus.coros.com/mcp` | The COROS MCP endpoint for the owner's account region: `mcpus` (US), `mcpeu` (Europe) or `mcpcn` (China). OAuth endpoints are read from its origin.                                                                                                                                                                                                                                                       |
| `SENTRY_DSN`             | no                           | —                             | Optional error reporting; empty means disabled. No account is required.                                                                                                                                                                                                                                                                                                                                   |
| `ORIGIN`                 | Node builds served over HTTP | —                             | **Build time, not run time**: the public origin baked into an adapter-node build (`paths.origin` in `vite.config.ts`), e.g. `ORIGIN=http://localhost:4173 pnpm build:node`. Without it SvelteKit 3's adapter-node treats every request as `https://<host>`, which breaks the WebAuthn origin, CSRF checks and cookie flags on plain HTTP. Vercel builds ignore it (the platform reports the real origin). |
| `PORT`                   | adapter-node only            | `3000`                        | Port of `node build/index.js`.                                                                                                                                                                                                                                                                                                                                                                            |

Test tooling (not read by the app):

| Variable             | Default                                            | Used by                                                                   |
| -------------------- | -------------------------------------------------- | ------------------------------------------------------------------------- |
| `TEST_DATABASE_URL`  | `postgres://coach:coach@localhost:5432/coach_test` | `pnpm test:integration`, `db:reset:test`                                  |
| `E2E_DATABASE_URL`   | `postgres://coach:coach@localhost:5432/coach_e2e`  | `pnpm test:e2e`, `pnpm lighthouse`                                        |
| `E2E_PORT`           | `4173`                                             | Playwright production server port                                         |
| `E2E_SKIP_BUILD`     | unset                                              | `1` reuses an existing `build/`                                           |
| `E2E_WEBKIT`         | unset                                              | `1` adds the WebKit project locally                                       |
| `E2E_PERF_ALONE`     | unset                                              | `1`: `--project=perf` runs only owner setup first                         |
| `E2E_SETUP_TOKEN`    | set by e2e global setup                            | this run's owner setup token (setup project); given for a deployed run    |
| `LIGHTHOUSE_SESSION` | unset                                              | session cookie value for `pnpm lighthouse --url`                          |
| `ADAPTER`            | `vercel`                                           | `node` builds with adapter-node                                           |
| `PGADMIN_URL`        | unset                                              | `pnpm db:setup` admin connection (CI); e2e owner worlds (docs/testing.md) |
| `LIVE_LLM`           | unset                                              | `1` and a key: `pnpm test:live` calls the model; without a key it throws  |
| `LIVE_LLM_DRY`       | unset                                              | `1`: `pnpm test:live` plays on the mock                                   |
| `LIVE_REPEAT`        | `1`                                                | `pnpm test:live`: passes of the nine conversations                        |
| `LIVE_COST_CAP_USD`  | `1`                                                | `pnpm test:live`: the most one pass may spend, in dollars                 |
| `LIFECYCLE_STRICT`   | unset (production)                                 | `1` in tests and e2e: see below                                           |

`TEST_DATABASE_URL`, `E2E_DATABASE_URL` and `EXPLAIN_DATABASE_URL` must name a local database:
everything that drops, truncates or rewrites them refuses, before connecting, a host other than
`localhost`, `127.0.0.1`, `::1` or a Unix socket, whatever the database is called, and nothing
overrides that (`disposableTarget` in `src/lib/server/db/migrate.ts`).

`LIFECYCLE_STRICT` is the one row above the app reads. `vite.config.ts` (the unit and integration
projects) and `e2e/global-setup.ts` (the e2e server) set it to `1`, so the lifecycle guard
(`src/lib/server/services/lifecycle-guard.ts`) throws on an illegal move of an observed lifecycle
instead of logging it, and a test run catches drift between a table and the code. Leave it unset
in production.

The variables that point Playwright at a deployment, or at the local build in a deployment's shape
(`E2E_BASE_URL`, `E2E_TEST_AUTH`, `E2E_BYPASS_SECRET`, `E2E_EXPECT_VERSION`, `E2E_DEPLOYED_LOCAL`,
`E2E_DEPLOYED_JOURNEY`) are described in docs/testing.md, "Deployed runs".

`EXPLAIN_DATABASE_URL` (default `postgres://coach:coach@localhost:5432/coach_explain`) is the
scratch database `pnpm db:explain` drops, migrates and fills with a two-year dataset on every run;
the reset refuses any name that does not end in `_test`, `_e2e` or `_explain`, so never point it
at the test or e2e database either. Local and CI only: never set it on Vercel, and never point it
at a database whose data matters (docs/development.md).

Vercel sets `VERCEL`, `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_BRANCH_URL`, `VERCEL_REGION` and
`VERCEL_GIT_COMMIT_SHA` automatically; the app uses `VERCEL_ENV` for `appEnv`, `VERCEL_URL` /
`VERCEL_BRANCH_URL` to recognise a preview's own host as its WebAuthn relying party
(`src/lib/server/auth/relying-party.ts`), and the commit SHA for the version string
(`0.1.0+<sha7>`, also returned by `/api/health`). Production's relying party is fixed in code:
`https://coach.nikocruz.com`, RP ID `coach.nikocruz.com`.

## The coach (M5)

`src/lib/server/agent/provider/select.ts` decides who answers, once per server, from
`LLM_PROVIDER`, `ANTHROPIC_API_KEY` and `COACH_LAUNCHED`, a constant in
`src/lib/server/agent/launch.ts` (`true` since coach-launch, #449; not an environment variable).

| Environment                | `LLM_PROVIDER`       | Coach                                                           |
| -------------------------- | -------------------- | --------------------------------------------------------------- |
| Any                        | `off`                | unavailable, `disabled`: every turn refused                     |
| Production, not launched   | anything else        | unavailable, `not_launched`: every turn refused, before any key |
| Production                 | unset or `anthropic` | `anthropic` with a key; `no_key` without one                    |
| Production                 | `mock`               | unavailable, `mock_in_production`                               |
| Development, test, preview | unset or `mock`      | the mock, its answers badged 'Practice coach'                   |
| Development, test, preview | `anthropic`          | `anthropic` with a key; `no_key` without one                    |

`no_key` and `mock_in_production` are misconfigurations: one startup warning names the variable,
and lookups that need no model still answer. A preview behaves like development, but `vercel.json`
turns Git preview deployments off, so there is none unless someone deploys one by hand.

**The owner's Vercel steps** (Project → Settings): `ANTHROPIC_API_KEY` set for Production only,
Sensitive; Fluid compute on, which the turn endpoint's 180 s `maxDuration` needs on the Hobby plan;
`LLM_PROVIDER` left unset to run the coach. To stop it, set `LLM_PROVIDER=off` for Production and
redeploy; to start it again, delete the variable and redeploy. The owner confirmed the key, Fluid
compute, the unset provider and the $5 daily cap before the launch (#449).

`COACH_MAX_DURATION_S` (180, `src/lib/domain/coach/budgets.ts`) is a code constant, not an
environment variable: the turn endpoint's `maxDuration`, from which every turn limit derives.
Without Fluid compute, change it to 60; `turnLimits(60)` is tested to still work.

`LIVE_LLM=1 ANTHROPIC_API_KEY=<a key of your own> pnpm test:live` runs the live suite against the
real model, never in CI; it drops and re-migrates `TEST_DATABASE_URL` (docs/development.md).

## Per environment

| Environment   | Where it runs              | Database                                                           | Notes                                                                                                                                                                                  |
| ------------- | -------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `development` | `pnpm dev` (Vite)          | local `coach_dev`                                                  | `.env` is loaded into `process.env` by `vite.config.ts` in dev.                                                                                                                        |
| `test`        | Vitest, Playwright, CI     | local/CI `coach_test`, `coach_e2e`                                 | Databases are dropped and re-migrated by the test setups.                                                                                                                              |
| `preview`     | Vercel preview deployments | Neon `preview` branch, shared by all previews (docs/deployment.md) | Same variables, preview-scoped in Vercel; never production data. Deployed on demand only. The golden path's run gets a throwaway branch of its own (docs/testing.md, "Deployed runs"). |
| `production`  | Vercel production          | Neon main branch                                                   | `ENABLE_TEST_ROUTES` must be unset.                                                                                                                                                    |

## Where secrets live

- **Local:** `.env` (git-ignored). Never commit it.
- **Vercel:** Project → Settings → Environment Variables, scoped per environment
  (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `ANTHROPIC_API_KEY`, and `OWNER_SETUP_TOKEN_HASH`
  while first-run setup is pending). Exactly what Production and Preview need, and what must
  never be set there: docs/deployment.md → "Hosted environment variables". Auth needs no other secret: sessions and recovery codes
  are random values stored only as hashes in Postgres.
- **Backups:** `CRON_SECRET`, `BACKUP_ENCRYPTION_KEY` and `BLOB_READ_WRITE_TOKEN` live in Vercel
  (Production only, Sensitive); the key also lives in the owner's password manager, which is the
  copy every restore drill uses. Previews never get them. Creating them: docs/deployment.md →
  "Set up backups".
- **COROS:** `COROS_TOKEN_KEY` lives in Vercel (Production only, Sensitive). It needs no other
  copy: a lost key means reconnecting COROS from Profile.
- **GitHub Actions:** only the optional `pg_dump` workflow needs secrets (`DATABASE_URL_UNPOOLED`,
  `BACKUP_PASSPHRASE`); it skips until they exist, and they stay unset while the repository is
  public (docs/deployment.md → "Backups"). Deploys need none: they run through the Vercel
  Git integration (docs/deployment.md).
