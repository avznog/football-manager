# Deploying

The app runs on the owner's OVH VPS, dev and production both, since 2026-12-02 (decisions 241 and 242).
GitHub Actions is the only thing that deploys: a push to `main` runs the checks and rolls out **dev**; a tag
`v*` pushed **by hand** runs them again and rolls out **production** (decision 119). Each rollout migrates
its database on the VPS before it replaces the container. A branch that is neither deploys nowhere.

| What you pushed | Workflow | Database | What it moves |
|---|---|---|---|
| a commit to `main` | `ci.yml` | `football_dev` | `https://dev.7orteils.bgonzva.fr` |
| a tag `v*`, by hand | `release.yml` | `football_prod` | `https://7orteils.bgonzva.fr` |
| anything else | `ci.yml`, checks only, on a pull request | — | nothing |

Where to look: « On the VPS » for the machinery and the secrets, « Shipping a version » for a release,
« Backups » for the data. Vercel and Neon hosted the app until the switch; their setup is kept at the end,
« History: Vercel and Neon », and nothing there is current.

---

## 1. The database

Postgres 18.7, `pg-shared` on the VPS, owned by the `vps-infra` repository and session: `football_prod` and
`football_dev`, each with an owner role that runs the migrations and an app role the app connects as. It
publishes no host port, so nothing outside the VPS reaches it directly. See « On the VPS ».

## 2. Migrations

The committed SQL in `db/migrations/` is applied by `deploy/deploy.sh` **on the VPS**, as the owner role,
before the new container starts. If the migration fails, the script stops and the old container keeps
serving. The checks (typecheck, lint, Vitest, the browser run) have passed on that same commit first.

Never `db:push` at a deployed database, and never `db:reset`: it refuses unless `ALLOW_REMOTE_RESET=yes`,
and there is no reason to set it. To migrate a copy, such as the one `scripts/pull-dev-db.sh` makes:

```bash
DATABASE_URL='postgres://…@localhost:5432/football_devcopy' npm run db:migrate
```

## 3. Reference data and the first account — `db:bootstrap`

```bash
DATABASE_URL='postgres://…' \
SUPER_ADMIN_USERNAME=benjamin \
SUPER_ADMIN_PASSWORD='something long and real' \
npm run db:bootstrap
```

This writes the six positions, the four built-in formations, and **one** user, marked super admin. Nothing else — no demo season; `npm run db:seed` refuses to run with
`NODE_ENV=production` and must not be talked into it, because its fake team would land in the real
season's statistics.

Why a script exists for this at all: signing up is invite-only by design (decision 008), and invites
come from a coach. An empty database has no coach, so without this there is no way in at all
(decision 052).

It is **idempotent**: running it again re-hashes the password and re-confirms the flag, which makes
it the password reset of last resort for the one account that has no coach to ask.

It refuses a password under 8 characters, and refuses `change-me` — that account can read and
rewrite every team on the instance.

**It has not been needed on the VPS**: the accounts came with the data restored from Neon. On a new, empty
database there, `pg-shared` has no host port, so the command needs an SSH tunnel like the one
`old-app.yml` opens. Nobody has run it that way yet.

## 4. Checking that a deployment works

`deploy.sh` waits for `/api/health`, which runs `select 1`, and fails the job if the container is not healthy
within 120 s. A green run is still not proof the app *works*: open the site and load one page that reads the
season.

**A green build does not mean `DATABASE_URL` is set.** The build deliberately does not need it (decision
075): the connection opens on the first query, not on import.

`SUPER_ADMIN_USERNAME` and `SUPER_ADMIN_PASSWORD` do **not** belong in the deployment: only `db/bootstrap.ts`
and `db/seed.ts` read them, from a command line.

## 5. First run, in the browser

1. Go to `/connexion` and log in with the username and password from step 3.
2. You have no team, so you land on **`/admin`**, the super admin's area (decision 235; every other
   account with no team lands on `/rejoindre`, invariant 5). Under « Nouvelle équipe », name the team
   and submit. You do **not** become a member: the page prints a one-use **coach code**, valid seven
   days. Send it to whoever runs the team — yourself included, from a second account, if you also
   coach it — and they join at `/rejoindre` with it. « Ouvrir » on the list enters any team under the
   « Mode administrateur » banner; « Comptes » lists every account and resets any password.
3. As the team's coach, `/equipe` → **« Inviter des joueurs »**: generate a code per player (or one code with several
   uses) and send it on WhatsApp. Each player chooses their own password; nobody types anybody
   else's.
4. `/equipe` → **« Réglages de l'équipe »**: the club's two colours. They are not decoration — the
   discs on the pitch and the team header are drawn in them (decision 011).
5. Add the season's matches from `/calendrier`. A match already played is typed up afterwards with
   « Saisir le match » (decision 047), so starting mid-season loses nothing.

## 6. On a real phone

The one check that cannot be automated, and the one that has caught the most: open the site on an
iPhone and on an Android, **outside, in daylight**, and walk a match. Is the turf legible in the sun?
Is the ACTION button reachable with a thumb? Does dragging a player onto a slot work without a mouse?

Every defect found in waves 3 and 4 was a screen stating something untrue and none of them failed a
test, which is why this step is in the definition of done rather than in a wish list.

---

## Upgrading later

Once the owner has validated the branch locally on a copy of dev's data (decision 246), squash-merge the
pull request. `ci.yml` then typechecks, lints, runs Vitest and the browser suite, builds the images and rolls
out **dev**, migrating its database first. Production is untouched and still serves the last tag.

**The window a migration has to survive**: the schema moves first, then the container is replaced, so the old
code answers against the new schema for a few moments. A migration that is not safe in that direction, a
dropped column or a narrowed type, is worth saying out loud in the pull request.

### Shipping a version

The version of the app is the `version` field in `package.json` and lives nowhere else. Cutting the tag
is a **deliberate human act**, four steps:

1. **Bump `package.json`'s `version` in the pull request that earns it** — a feature is a minor, a fix is
   a patch, and a hyphen makes it a pre-release (`2.0.0-beta.1`, decision 110). One number, one commit,
   reviewed with the change that justifies it.
2. **Squash-merge it and let `ci.yml` finish green.** Dev is migrated and rolled out by the same run.
3. **Look at dev.** `https://dev.7orteils.bgonzva.fr`, at 390 px, in both themes, on the screens the change
   touches. Production has not moved yet, so there is still time to find the defect.
4. **Tag it and push the tag.** From a `main` that is up to date with `origin`, with the version
   `package.json` holds:

   ```bash
   git switch main && git pull
   git tag -a v1.11.0 -m "What this version brings"
   git push origin v1.11.0
   ```

   A tag that already exists is not a way to ship again — see below.

**Asking which commit a tag is on: `git rev-parse <tag>` is the wrong command.** `git tag -a` creates an
annotated tag, which is an **object of its own**, and that object's hash is what `rev-parse` prints — not
the commit. So `git rev-parse v1.0.0-beta.6` answers `3544bcd`, which is no commit at all, while the
commit is `646b830`. Two things make this worth a paragraph rather than a footnote: it has already been
written into this repository's own documents as fact, and the obvious way of checking the method
**confirms it**, because `v1.0.0-beta.5` is lightweight — `git cat-file -t` says `commit` for that one and
`tag` for the next — so the same command is right for one tag and wrong for the other. Ask instead:

```bash
git rev-parse v1.0.0-beta.6^{commit}   # the commit, for either kind of tag
git log -1 v1.0.0-beta.6               # same, and prints the message with it
```

`git rev-list --count v1.0.0-beta.6..origin/main` dereferences on its own, so **how far behind the tag is
stays right while the hash is wrong** — which is how a wrong hash sat next to a right count with nothing
failing in between.

Then **watch `release.yml`** — `gh run watch` or the Actions tab. It gates the tag, re-runs the same
checks on the tagged commit, builds the images, migrates and rolls out production on the VPS, and publishes
the GitHub release last, so a release page never names a version that failed to migrate or
failed to deploy (decisions 108 and 110). A green run is still not proof the app *works*: open
`https://7orteils.bgonzva.fr` and load one page that queries the database, for the reason in §4.

**If the gate refuses the tag**, nothing was migrated and nothing was deployed — that is the point of
putting it first. The error names the exact command, and it is always the same shape:

```bash
git push origin :refs/tags/v1.11.0   # delete it on the remote
git tag -d v1.11.0                   # and locally
```

Then fix the cause and tag again. There are two causes. The tag did not equal `v$(package.json version)`
**at the commit it points at** — so either tag the version the commit actually claims, or bump
`package.json` in a pull request first, which is step 1. Or the commit is not reachable from
`origin/main` — so merge the branch and tag the commit on `main`, because only `main` has been through a
pull request, CI and a look at 390 px.

### Retrying a failed release, and why re-pushing the tag is not it

**`git push origin v…` for a tag the remote already has, at the same commit, does nothing at all.** It
prints `Everything up-to-date`, emits no push event, and `release.yml` never starts — so "re-push the tag
to retry" is not a procedure, it is a no-op that looks like one. The retry is the run:

```bash
gh run list --workflow=release.yml --limit 5
gh run rerun --failed <run-id>
```

`--failed` re-runs the failed job and everything downstream of it, on the same commit, which is exactly
what a retry means here. The jobs are built to survive it: `deploy.sh` applies committed SQL that
Drizzle's journal makes a no-op when it has already run, and the release step checks for an existing
release and publishes nothing twice.

Re-pushing the tag *does* fire a run if the tag is force-moved to a different commit — and that is a
production deploy with no pull request in front of it, which is a different act with a different risk, not
a retry.

### Rolling back does not work by tagging an older commit

Tempting and **broken in two independent ways**, so do not reach for it under pressure:

- **The workflow would not run.** A `push` event resolves a `uses: ./.github/workflows/…` reference from
  the *pushed ref's own commit*, not from `main`. An old commit
  carries the workflows of its day: before `release.yml` existed nothing happens at all, silently, and
  before 2026-12-02 the jobs deploy to Vercel. The gate also refuses a tag whose version is not that
  commit's own.
- **The schema would not come back.** `npm run db:migrate` is forward-only; there are no down migrations
  in this repository and the production database has already applied whatever the newer version needed.
  Production would end up serving the older code against the newer schema, which is the one combination
  nothing has ever tested.

So a rollback is a **forward** fix: revert on `main` in a pull request, bump the version, merge, look at
dev, tag. If production is down and that is too slow, the break-glass route is on the VPS, with one of the
tags still kept there: `cd /opt/apps/football-manager-prod && ./deploy.sh prod <previous tag>`. It moves
code and not schema.

To find what a tag contains, `git show v1.0.0-beta.3`. To see which version is **live**, read the latest
tag — not `package.json` on `main`, which is now allowed to be ahead of production, and normally is
between a merge and the decision to ship.

## Running the whole stack locally with Docker — optional

The deployment is `deploy/compose.yml`, on the VPS. The `compose.yaml` at the root is something else: a way
to run a production build locally, with its own Postgres 17 (production runs 18.7), without a Homebrew
service. It is **an addition, not a replacement**. `npm run dev` against the Homebrew
Postgres is still the development loop (decisions 016 and 077).

Two things it is good for: checking a production build before pushing, and giving a machine with no
Homebrew a database. It does not reproduce CI's database, which is `postgres:18.7`.

```bash
npm run docker:db                     # Postgres 17 alone, on 5432, for `npm run dev` on the host
docker compose run --rm migrate       # apply the committed migrations
npm run docker:up                     # build and start the app on http://localhost:3000
npm run docker:logs                   # follow it
npm run docker:down                   # stop; add docker:reset to drop the volume too
```

### `up` leaves a schema with nobody in it

`docker compose up` starts `db`, `migrate` and `app` — and that is all. Both services that create
users sit in the `setup` profile, which `up` does not start, so the app comes up on port 3000 with a
migrated schema and zero rows in `users`. There is no password that works, and the login screen
cannot say so: **`admin`/`admin` and `admin`/`change-me` both fail on a freshly `up`ped stack.** The
first because no account exists at all; and even after `db:bootstrap`, `change-me` is refused by
design — `db/bootstrap.ts` blacklists the demo password and enforces a minimum length, so `admin` as
a password is refused too (decision 052). `admin`/`change-me` is a *seed* account: it exists only if
you ran the seed.

Two ways out, and they are different things:

```bash
# A demo season you can click through: `admin` / `change-me`, and the squad on `motdepasse`.
npm run docker:seed

# Or one real super admin and reference data, no demo data — the production path, as in step 3.
SUPER_ADMIN_USERNAME=admin SUPER_ADMIN_PASSWORD='…' docker compose run --rm bootstrap
```

Take the seed when you want to see the app full of a season; take bootstrap when you want the local
stack to behave like the deployment, where the first account is the only account. The seed is local
only: it is built from the `tools` image, which sets no `NODE_ENV`, and `db/seed.ts` refuses to run
under `NODE_ENV=production` precisely so known passwords cannot reach a real database.

Notes worth having before something surprises you:

- The credentials are the ones `.env.example` and CI already use — `football` / `football` /
  `football_manager` — so nothing else has to be reconfigured. They are development credentials and
  the compose file is not for production.
- `app` waits for `db` to be healthy *and* for `migrate` to exit successfully, so the first request
  never hits a schemaless database.
- The `app` image is built with `NEXT_OUTPUT_STANDALONE=1`, which is the only thing that turns on
  `output: "standalone"` in `next.config.ts`.
- Data lives in the named volume `db-data`. `docker compose down` keeps it; `npm run docker:reset`
  deletes it.
- Set `APP_PORT` or `POSTGRES_PORT` if 3000 or 5432 is taken.
- `npm run test:e2e` still drives `localhost` on the host (decision 043); point its `DATABASE_URL`
  at the compose Postgres if you want to use it instead of Homebrew.

## Backups

**Production is backed up by the VPS, not by this repository** (decision 243). vps-infra's scheduler dumps
`football_prod` from `pg-shared` every night at 02:40 UTC (`pg_dump --format=custom`, `public.sessions`
data excluded), encrypts it with age to the owner's key and uploads it with rclone to Google Drive as
`football-prod-<stamp>.dump.age`: 30 days of dailies and about 12 monthlies. The monthly restore test is not
enabled: it would put a private key on the VPS, which is the owner's call (decision 243).
Its destination is `FOOTBALL_BACKUP_REMOTE` in `/opt/infra/.env` on the VPS, which belongs to the
vps-infra repository and session. This repository's own backup workflow (decision 238) is gone: it could
only reach Neon, which is retired, and a GitHub runner cannot reach `pg-shared`.

**A backup now, by hand**: Actions → « backup » → Run workflow (decision 244). It runs the VPS's own
backup over SSH (`docker exec infra-scheduler backup football-prod`), so the file lands in the same Drive
folder with the same encryption and retention; the run's summary shows the file name, its size and the
table count. A « SKIPPED » from the VPS (not configured there) fails the run. Avoid 02:40–02:45 UTC: it
would wait for the nightly run.

**Restore** (unchanged): `age -d -i <the owner's key> football-prod-….dump.age | pg_restore --no-owner
--no-privileges --dbname=<an empty database>` with a `pg_restore` 18, never over production, then
vps-infra's roles script so the app role gets its grants back.

## On the VPS

> **Since 2026-12-02 this is production** (decision 242). The Vercel project is paused, Neon holds a frozen
> copy as of the switch, and no workflow touches either.

Decision 241, mirrored from lawyer-crm (its ADR 0066). `7orteils.bgonzva.fr` and `dev.7orteils.bgonzva.fr`
point at the VPS (A records at Gandi, 2026-12-02), and Caddy (vps-infra) serves them over HTTPS.

- **Shared layer** (repo `avznog/vps-infra`, its own session): the external Docker network `infra`, Postgres
  `pg-shared` (postgres:18.7, no host port) holding `football_prod` and `football_dev`, each with an owner
  role (`football_<env>_owner`, runs the migrations) and an app role (`football_<env>_app`, what the app
  connects as). vps-infra's roles script grants the app role; re-run it after a restore. Caddy and DNS are
  vps-infra's and the owner's, at the switch.
- **Images**: `vps-images.yml` builds the Dockerfile's `runner` and `migrate` targets and pushes them to
  GHCR (`ghcr.io/avznog/football-manager[-migrate]`), tagged `dev-<sha>` + `dev` from `main`, `vX.Y.Z` from
  a tag.
- **Rollout**: `vps-deploy.yml` renders `.env` from the `DEV_*` or `PROD_*` repository secrets and variables
  (`deploy/render-env.sh`, keys in `deploy/env.keys`), copies it with `deploy/compose.yml` and
  `deploy/deploy.sh` to `/opt/apps/football-manager-<env>/` over SSH as `deploy`, logs Docker in to GHCR with
  the job's own token in a throwaway config, and runs `deploy.sh <env> <tag>`: pull, migrate as the owner
  (the migration runs **on** the VPS — a runner cannot reach `pg-shared`), `up -d`, wait for
  `/api/health`, keep three tags. Ports 127.0.0.1:3002 (prod), 3003 (dev); containers
  `football-manager-prod-app`, `football-manager-dev-app`.
- **Always on** since decision 242: the VPS jobs are the only deploy jobs. (`VPS_DEPLOY_ENABLED` gated them
  during the move; it is deleted and no longer read.)
- **Rollback**: on the VPS, `cd /opt/apps/football-manager-<env> && ./deploy.sh <env> <previous tag>`.

| Name | Kind | Value |
|---|---|---|
| `VPS_HOST`, `VPS_KNOWN_HOSTS` | secrets | the VPS address and its pinned host-key lines |
| `VPS_SSH_KEY` | secret | this repository's own ed25519 key; its public half in `deploy`'s `authorized_keys` |
| `VPS_USER` | variable | `deploy` |
| `DEV_DATABASE_URL`, `PROD_DATABASE_URL` | secrets | `postgres://football_<env>_app:…@pg-shared:5432/football_<env>` |
| `DEV_MIGRATE_DATABASE_URL`, `PROD_MIGRATE_DATABASE_URL` | secrets | the same with `football_<env>_owner` |
| `DEV_DB_POOL_MAX`, `PROD_DB_POOL_MAX` | variables | `10`: a long-lived container must not run on the default pool of 1 |
| `PROD_OPENROUTER_API_KEY` | secret, optional | the équipe type's model |

**A local smoke test** (how decision 241 was checked): a `postgres:18.7` container on a throwaway network
with the alias `pg-shared` and the two roles, both targets built as `local/football-manager[-migrate]:smoke`,
then `REGISTRY=local INFRA_NETWORK=<network> HOST_PORT=<port> DEPLOY_SKIP_PULL=1 ./deploy.sh dev smoke` in a
directory holding the two deploy files and a `.env`.

## The FSGT archives (decision 245)

The « Championnat » pages read the FSGT live (cached 12 h) and its archives from `fsgt_archive_matches`.
Fill that table once, on production: Actions → **fsgt-archives** → Run workflow, « commit » ticked,
« seasons » empty for the last archived season only — 2025/26, the one the owner wants (≈ 5 min; it can
be re-run, it skips what is there). When the FSGT
archives a season, run it again with that season's id alone. Dry run first if in doubt: unticked, it
reads and counts and writes nothing.

## Environment variables, all of them

| Variable | Where | Why |
|---|---|---|
| `DATABASE_URL` | on the VPS, rendered from the `DEV_DATABASE_URL` or `PROD_DATABASE_URL` secret (app role); locally, `.env.local`, and the shell for `db:*` scripts | The only variable the application itself needs. |
| `MIGRATE_DATABASE_URL` | on the VPS, from `DEV_…` or `PROD_…` (owner role) | What `deploy.sh` migrates with. The app container never sees it. |
| `DB_POOL_MAX` | on the VPS, from the `DEV_…` or `PROD_…` variable | The size of the connection pool. |
| `OPENROUTER_API_KEY` | optional: on the VPS from `PROD_OPENROUTER_API_KEY` or `DEV_OPENROUTER_API_KEY`; locally, `.env.local` | The model behind the équipe type. Without it the screen shows the algorithm's sevens. |
| `APP_ENV` | on the VPS, written by `deploy/render-env.sh` | `production` or `preview` (dev), from the prefix and never from a secret. |
| `OLD_APP_TEAM_SLUG` | a GitHub repository **variable**, not a secret: Settings → Secrets and variables → Actions → **Variables**. Production value `les-7-orteils-de-la-main` | The team `info-radarlocal` belongs to. `old-app.yml` hands it to `push-match` and `sync-ratings` as `TEAM_SLUG`, and both jobs refuse to start without it, because every query those scripts make here is scoped to that one team (decision 236). A slug is no credential and the scripts print it. |
| `TEAM_SLUG` | the shell, or `--team <slug>` on the command line | Which team a script in `scripts/` works on. Every script that reads or writes a team's data requires it — the three `info-radarlocal` ones, `import-fixtures`, `import-emails`, `import-passwords`, `import-ratings`, `import-radarlocal`, `rebuild-matches`, `assign-positions-from-play` — and refuses with « ABANDON » when it is missing or names no team. `audit-screens` defaults to the demo team `as-dimanche`. `db:refreeze` takes none on purpose: it replays every team's matches under their own `team_id`. |
| `SUPER_ADMIN_USERNAME` | command line, once | The first account, in `db:bootstrap`. |
| `SUPER_ADMIN_PASSWORD` | command line, once | Its password. Never on the VPS, never in a GitHub secret. |
| `ALLOW_REMOTE_RESET` | nowhere | Exists so `db:reset` can refuse. Do not set it in production. |

## History: Vercel and Neon, until 2026-12-02

**Nothing in this section is current, and none of its commands should be run.** It is the setup the app had
before the move to the VPS (decisions 241 to 243), kept as it was written because the decisions and the
session log refer to it, by its old section numbers §1, §2 and §4. The secrets it names are deleted, and so is
`vercel.json`.

Vercel for the application, Neon for the database, and GitHub Actions between them — in two halves
(decision 119): a push to `main` runs the checks, migrates the **preview** schema and then deploys the
preview; a tag `v*` pushed **by hand** migrates **production** and then deploys it. **Both deployments
are issued by a workflow with the Vercel CLI, not by Vercel's Git integration**, which `vercel.json`
turns off for every branch including `main`. Nothing else deploys anywhere, and now by construction
rather than by a dashboard setting.

This has been done for real — a Neon project and a Vercel project both called `football-manager`,
the latter under the `avznog-team` scope and connected to `avznog/football-manager` on GitHub. So
what follows is both the record of how this instance was set up and the procedure for another one.

### 1. The database — Neon

Interactive signup, so the owner does this. **Done** for the live instance.

1. Create a project on [neon.tech](https://neon.tech). Region: **Frankfurt** or **Paris** — the
   team is French, and every request in this app reads the database, so a round trip across the
   Atlantic is felt on every screen.
2. Copy the **pooled** connection string. It looks like:
   ```
   postgres://user:password@ep-something-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require
   ```
   The pooled one, with `-pooler` in the host: `db/client.ts` opens one connection per serverless
   invocation, and a direct connection runs out of them.

### 2. Migrations

**After the first one, CI does this.** The committed SQL is applied by GitHub Actions — never from the
Vercel build command, never by hand before a deploy (decision 078) — and *which* database it reaches is
decided by what was pushed (decision 119):

| What you pushed | Migration job | Database | Deploy job, after it | What it moves |
|---|---|---|---|---|
| a commit to `main` | `migrate-preview` in `.github/workflows/ci.yml` | the preview branch, `PREVIEW_DATABASE_URL` | `deploy-preview`, same workflow | the preview, expected at `dev.7orteils.bgonzva.fr` |
| a tag `v*`, by hand | `migrate-production` in `.github/workflows/release.yml` | production, `DATABASE_URL` | `deploy-production`, same workflow | production, `7orteils.bgonzva.fr` |
| anything else | — | — | — | nothing |

Both migration jobs run only once typecheck, lint, Vitest and the browser run have passed on that same
commit, both have their own concurrency group with `cancel-in-progress: false` so a second push can never
interrupt SQL that has started applying, and both **fail loudly when their secret is absent** rather than
skipping: a migration that silently did not happen is the thing being prevented.

The fourth and fifth columns are the half decision 078 could not have. Each deploy job `needs` its own
migration job, so the schema provably arrives before the code that expects it — **on the preview as much
as on production**, which is why the seconds-wide race 078 documented is gone rather than merely
survivable. That is the whole reason the deployments are issued here instead of by Vercel's Git
integration: the integration starts building the moment the push lands and nothing can order it after a
migration.

Two repository secrets, set once each — a string in Vercel cannot be read back, so every place that
needs one gets its own paste:

```bash
gh secret set DATABASE_URL --repo avznog/football-manager           # the pooled production string
gh secret set PREVIEW_DATABASE_URL --repo avznog/football-manager   # the pooled string of the Neon preview branch
```

This is the *only* way migrations reach production now, including the first one. That was not the
plan — this section used to say the first migration had to come from a shell, because there is no
schema to serve against until it has run — but on the push that merged the `migrate` job itself, CI
applied it: `migrations applied`, 41 seconds, against a database that had none. A brand-new Neon
database needs nothing from a laptop.

Running it by hand is still the way to migrate a database CI does not know about — a restored copy, or a
scratch Neon branch:

```bash
DATABASE_URL='postgres://…-pooler…/neondb?sslmode=require' npm run db:migrate
```

Migrations are committed SQL (`db/migrations/`), so this applies exactly what CI tested. Never
`db:push` at a production database, and never `db:reset` — it refuses unless `ALLOW_REMOTE_RESET=yes`,
and there is no reason to set it.

If the Neon project was attached through Vercel's marketplace rather than created by hand, take the
string from the **Neon** dashboard: `vercel env pull` hands back an empty value for it, see §4.

#### Still to verify — the two questions left

What has been checked against the GitHub and Vercel APIs, and is therefore fact: all three secrets
exist (`DATABASE_URL`, `PREVIEW_DATABASE_URL`, `VERCEL_TOKEN`) and both variables exist with the right
values, so a push to `main` will not go red for want of a credential; the Vercel project's production
branch is parked on `vercel-production-placeholder`; `7orteils.bgonzva.fr` is attached to the
**Production environment** with no git-branch pin, so a `--prod` deploy from `release.yml` takes it.

**1. Does `PREVIEW_DATABASE_URL` hold the Neon *preview* branch's pooled string, and not production's?**
That the secret exists is verified; **what is inside it is not, and cannot be from any session** — the
GitHub API returns a secret's name and its timestamps and never its value, and the Vercel copies are
marked sensitive precisely so the production connection string cannot be read back. So the only person
who can answer is the owner. It matters more than it looks: if that secret holds the **production**
string — pasted there before the preview branch existed, or copied from the wrong tab — then every push
to `main` now migrates production, which is precisely the ordering decision 119 was written to stop, and
nothing anywhere would say so, because the job would print `migrations applied` and go green. Please open
it once and confirm the host and database name are the preview branch's.

**2. Does the Neon `preview` branch exist at all?** Unverified. The same unreadability hides it: a
session cannot resolve a connection string it cannot read, and nothing in the repository names the
branch. If it does not exist, the answer to question 1 is « production » by default.

No longer one of the questions, and §4 has the detail: `dev.7orteils.bgonzva.fr` is **pinned to the git
branch `main`**, and a CLI-issued preview **is observed to take it** — `vercel inspect` shows a
`target preview` deployment holding the alias. What that does not show is that
`VERCEL_GIT_COMMIT_REF: main` is *why*, and the experiment that would settle it is one nobody should run
against the owner's own review surface.

### 4. Vercel

The project is `avznog-team/football-manager`, connected to `avznog/football-manager`. **Nothing is
deployed from git.** `vercel.json` turns `git.deploymentEnabled` off for every pattern including `main`,
so the Git integration issues no deployment for any push, ever; both deployments come from the Vercel CLI
inside a workflow — `deploy-preview` in `ci.yml` after the preview migration, `deploy-production` in
`release.yml` after the production migration, the CLI pinned to `vercel@61` in both (decision 119). That
is what makes the ordering deterministic instead of "within seconds", which is the whole trade decision
078 had rejected, and it is now had on the preview too. `vercel --prod` from a laptop still works and is
the break-glass route, but it skips the gate, the checks and the migration, so it is an incident tool and
not a way to ship.

**Where an earlier draft of this section was wrong, because it is the mistake to learn from.** It said a
`main` push produced a **Preview** deployment from the Git integration, on the strength of the project's
production branch being parked. Checked against the Vercel API: the last three deployments the
integration ever made were `main` squash-merges and all three were `target=production` — so until the day
the branch was parked, **merging deployed production** — and the merge after it was parked produced no
deployment at all: no Vercel record, no commit status, no GitHub deployment. Both halves of the claim
were false, in opposite directions, and nothing in the repository could have told anybody. Hence the
design: a deployment issued by a workflow is a deployment whose behaviour is readable in git.

The production branch is still parked on `vercel-production-placeholder` (verified), and it is worth
keeping — with the integration off, it is a second thing that would have to be wrong before a push could
reach production. It is no longer what the split rests on.

#### Every deploy is one upload: `--archive=tgz`

Both `vercel deploy --prebuilt` calls pass `--archive=tgz` (decision 240). Without it the CLI uploads the
prebuilt tree **file by file**, thousands of uploads per deploy, and the Hobby plan refuses every deploy
for 24 hours past 5000 a day: « Too many requests - try again in 24 hours (more than 5000, code:
"api-upload-free") ». The archive counts as one. Despite its message the limit behaves like a rolling
window (an archive deploy passed twenty minutes after a refusal on 2026-12-01), so wait a little and rerun.
The deploy step also retries itself once after 30 s, for the « fetch failed » the CLI has thrown after a
finished upload; with the archive a retry is one more upload, not thousands. If both attempts fail, the
retry is still `gh run rerun --failed <run-id>`.

#### The one bit of dashboard state this still depends on

`7orteils.bgonzva.fr` is attached to the **Production environment** with no git-branch pin (verified), so
`vercel deploy --prebuilt --prod` takes it. `dev.7orteils.bgonzva.fr` is **not** like that: it is pinned
to the git branch `main` (`gitBranch=main`, read from the API, which is how this was found). A domain
assigned to a git branch cannot be re-pointed with `vercel alias set` — Vercel refuses — so the CLI's
preview deployment takes that domain only if it carries `main` as its own git-branch metadata. That is why
`deploy-preview` sets `VERCEL_GIT_COMMIT_REF: main` explicitly instead of trusting the CLI to infer it
from the Actions environment.

**The domain is observed to take a CLI preview deployment. The mechanism is still inferred.** Those are
two claims and only the first has been checked, so they are stated separately rather than as one
sentence:

```bash
vercel inspect https://dev.7orteils.bgonzva.fr
#   id      dpl_6PrsBKkc9hUv23Q7qYcWHFf65ZD2
#   target  preview
#   status  ● Ready
#   Aliases ╶ https://dev.7orteils.bgonzva.fr
```

`target preview` holding that alias is the observation, and it settles what was doubted: a CLI-issued,
`--prod`-less deployment does take the branch-pinned domain. It was confirmed a second way on the `main`
push for #113 — the `deploy preview` log prints a `*.vercel.app` URL and **no alias line at all**, so
the proof there is that `dev.7orteils.bgonzva.fr/connexion` and that deployment's own `/connexion` return
byte-identical bodies while production's differs. **Re-check by comparing bodies or by `vercel inspect`,
never by reading the log for an alias line that is not printed.**

The sharpest instance is the `main` push for #134 (run 36979080977, all four jobs green):
`dpl_F4obsfm3r4Qkb55m31Zqf12YEvTq`, `target preview`, holding the alias, with `created` **53 seconds**
before the `inspect`. That short interval is the part worth keeping — it ties the alias to *that run's*
`deploy-preview` rather than to some earlier deployment that happened to still hold the domain, which no
single `inspect` of a long-settled deployment can do. When checking this again, read `created` as well as
`target`.

What is *not* observed is that `VERCEL_GIT_COMMIT_REF: main` is what wins the alias. Everything above is
equally consistent with the pin being irrelevant and the domain going to the latest preview deployment
whatever branch it claims. The discriminator would be a CLI preview deploy carrying a *different* ref and
failing to take the domain — and **nobody has run it, deliberately**: it would point the one preview the
owner reviews at something else, which is the state the whole split exists to prevent. So keep setting
`VERCEL_GIT_COMMIT_REF`, and treat the reason as a working hypothesis rather than a measured fact.

If the domain ever stops taking the deployment, the fallback is one dashboard action by the owner —
remove the `main` pin from that domain, after which the job can alias it explicitly with
`vercel alias set <url> dev.7orteils.bgonzva.fr`.

If it ever has to be re-linked:

```bash
vercel link --yes --project football-manager
vercel git connect --yes
```

Next.js is detected without configuration. `vercel.json` holds two rules and nothing else: the git rule
below, and `"regions": ["lhr1"]` so the functions run in the same city as the database (decision
111). It is read from the repository rather than the dashboard, which is why the CI build honours it too.
The build command is the default `npm run build`, and it deliberately does not migrate: decision 078 says
why.

#### Whether a `proxy.ts` change reached a deployment: ask two paths, not one

A route added to `PUBLIC_PATHS` in `proxy.ts` can be confirmed from outside with no secret and no
account, which is not obvious when the route itself is built to look absent. The trick is that the
answer only means something **as a pair**, against a control path that is deliberately *not* public:

```bash
curl -si https://dev.7orteils.bgonzva.fr/api/dev/trace       | head -1   # 404
curl -si https://dev.7orteils.bgonzva.fr/api/dev/nope-control | head -1   # 307 → /connexion?suivant=…
```

The control path 307s to `/connexion`, which is the proxy refusing an unauthenticated request. The real
path does not — so it was let through, reached its handler, and the `404` is that handler's own gate
answering rather than Next failing to route. **Neither response says anything alone**: the 404 is
indistinguishable from an absent route, and the 307 is what every path gets. It is the difference between
them that locates the `PUBLIC_PATHS` entry in the deployed code.

The same pair run against production returns `307` for *both*, which is how production is known to carry
no trace route at all — no tag has been cut since it was added. Worth noting which of those is a gate and
which is a circumstance: the absent code and the unset `TRACE_SECRET` are circumstances a tag would
change, and `isTraceSinkEnabled` refusing `VERCEL_ENV === "production"` is the gate. Only count the gate.

#### The Git integration deploys nothing

```json
{ "git": { "deploymentEnabled": { "**": false, "*": false, "main": false } } }
```

Read it as "nothing, ever, including `main`". `main` is listed explicitly and set to `false` rather than
left to `**`, because that key used to be `true` and an unexplained deletion reads like an oversight; and
because of Vercel's rule that a branch matching several patterns deploys if **any** of them is `true`,
which is what made the old `main: true` win over `**: false`. With every value `false`, that rule has
nothing to act on.

Three keys because of one trap worth keeping written down: the patterns are
[minimatch](https://github.com/isaacs/minimatch), where **`*` does not match a `/`** — and every
branch in this repository is `feat/<slice>`, so a lone `*` would have matched `main` and missed every
branch it was written to stop. `**` crosses the slash; `*` is kept because it costs nothing and the
next reader should not have to know which one does the work.

This is a `git.deploymentEnabled` rule rather than an `ignoreCommand`, which is the other way to do it:
`ignoreCommand` starts a build container and then exits early, so it shows a cancelled deployment per
push and bills for the start-up. `deploymentEnabled` means the deployment is never created.

Decision 080's *intent* — a `feat/<slice>` branch deploys nothing — is what survives; its *mechanism*, an
allow-list with `main` in it, does not, because the deployments moved into CI (decision 119).

#### One variable name, two databases, and the trap in it

The application reads `DATABASE_URL` and nothing else. In Vercel that name is **scoped per
environment**: the Production scope holds the pooled production string and the Preview scope holds the
pooled string of the Neon **preview** branch, so the same code reads a different database depending on
which deployment is answering. That is the whole mechanism behind decision 119's split — CI decides which
*schema* moves, and Vercel's environment scoping decides which *data* a running copy sees. Both are
marked **sensitive**, with two consequences, and the second one cost three builds:

- **Nothing can read it back** — not the dashboard, not `vercel env ls`, not `vercel env pull`, which
  writes `[SENSITIVE]` where the value would be. That is the point of the setting. It is also why both
  strings have to be pasted independently into the two GitHub secrets in §2, and why a session that
  needs to run a migration has to ask for one rather than fetch it.
- **A sensitive variable does not exist during the build.** Vercel exposes it at runtime only. The
  first three deploys failed with `DATABASE_URL is not set` about a variable that was set, correctly,
  for Production — because `db/client.ts` read it at module scope and `next build` imports every
  route to collect page data. That is fixed at the root (decision 075) rather than by un-marking the
  variable, which would have traded a permanently readable production password for nothing.

**A green build does not mean `DATABASE_URL` is set.** The build deliberately does not need it
(decision 075): the connection opens on the first query, not on import, so a deploy with no database
compiles perfectly and then answers every page with « Un problème est survenu ». The proof that the
variable is right is step 5, in a browser. If the site builds and every screen fails, it is this
variable — the server log will say so in as many words.

`SUPER_ADMIN_USERNAME` and `SUPER_ADMIN_PASSWORD` are **not** needed in Vercel. They are read by
`db/bootstrap.ts` and `db/seed.ts`, both of which run from a command line, never from the
application. Leaving a password in the deployment environment for no reason is how it leaks — and it
happened here on the first attempt: both were set on the Vercel project, along with a
`TEST_DATABASE_URL` that nothing in the repository reads at all. All three were removed. A password
for the one account that can read and rewrite every team on the instance, once it has been somewhere
it did not need to be, is reset rather than reasoned about: run `db:bootstrap` again with a new one.

#### The preview deployment, and the gun that used to be loaded

`DATABASE_URL` used to be set for Preview with **the same value as Production**. While every branch
deployed, that meant every pull request previewed against the real season and a Server Action tapped in a
preview wrote to it — the same hand that opens a preview to check a lineup editor, writing to the season
the team's statistics come from. Vercel Authentication kept the reachable set to the team scope rather
than the internet, which made it survivable, not fine.

Decision 080 unloaded it by removing the previews. Decision 119 brings one preview back on purpose and is
meant to pay the price 080 deferred — **a separate Neon preview branch**, with its own connection string
in the Preview scope and in the `PREVIEW_DATABASE_URL` secret. Whether the two strings really are two is
question 1 above, so this paragraph describes the intent and not a verified fact. The intent: exactly one
preview deployment, issued by `deploy-preview` on a merge to `main`, a real running copy of the app
against data nobody's season depends on.

A `feat/<slice>` branch still gets nothing, which was 080's point — but by a different mechanism now:
nothing outside a workflow can deploy at all, `pull_request` reaches no deploy job, and `release.yml`
only fires on `refs/tags/v*`. If per-branch previews are ever wanted, that is a separate change — a job
condition rather than a `vercel.json` key — and it would want the same Neon branch this one does.

#### Turn Deployment Protection off

**Done** for the live instance — production answers `200` and the French login form. Kept here
because it is the first thing to check if the site ever goes silent for the squad.

A new Vercel project has **Vercel Authentication** on. While it is on, every request is answered with
a `302` to `vercel.com/sso-api` and only members of the Vercel team can open the app:

```
$ curl -sI https://football-manager-avznog-team.vercel.app/connexion
HTTP/2 302
location: https://vercel.com/sso-api?url=…
```

This project's whole point is that a dozen amateur footballers join it with a code sent on WhatsApp.
None of them has a Vercel account, and inviting them to one to look at a match sheet is absurd — so
**Settings → Deployment Protection → Vercel Authentication → Disabled**, for production at least.
Steps 5 and 6 below are impossible until it is off: the phone in daylight sees the Vercel login page.

Leaving it on for *preview* deployments is reasonable and costs nothing, since a preview is only ever
opened by whoever is shipping — but it does mean the « look at the preview » step below is done from a
browser logged into the Vercel team. Whether protection is currently on for Preview has not been checked;
if `dev.7orteils.bgonzva.fr` answers a `302` to `vercel.com/sso-api`, that is what it is, and it is
working as configured rather than broken.

#### If the database came from the Neon integration

Attaching Neon through Vercel's marketplace, rather than `vercel env add` by hand, writes eighteen
variables under a prefix the integration lets you choose — **`NEONDB_` today**, and it was
`FOOTBALL_MANAGER_` until the owner renamed it (`…_DATABASE_URL`, `…_PGHOST`,
`…_POSTGRES_PRISMA_URL`, the unpooled and non-pooling variants, …). The prefix is worth nothing to
this repository and can be changed at will, which is the point: **the application reads none of
them.** It reads
`DATABASE_URL` and nothing else, so that one still has to exist on its own — the integration creates
it too, but check it is there and that it holds the *pooled* string. Do not be tempted to make the app
read the prefixed one instead: that ties this code to one integration's naming for no gain.

Their values are stored sensitive, which has one consequence worth knowing before you go looking for
it: `vercel env pull` writes them back as `DATABASE_URL=""`. Vercel will not hand a sensitive value
back out, not even to the account that owns it. So the connection string for step 2's migrations has
to be copied from the **Neon** dashboard, not pulled from Vercel.
