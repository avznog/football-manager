# COST.md — what this project has cost, and what that number is not

## AI development cost (tokscale), per machine

The owner works on two machines, and tokscale only reads the transcripts of the machine it runs on, so
**one row per machine**: each machine's transcripts hold only its own sessions, so the **total is the sum
of the rows** with nothing counted twice. **A session refreshes only the row of the machine it runs on**,
at the end of a feature batch or before a release, in the same PR as the work.

| Machine | Measured | Period covered | Cost, list price | Bedrock eu. ≈ +10 % | Messages |
|---|---|---|---:|---:|---:|
| Linux (`benjamingonzva`) | 2026-12-10 | 2026-09-23 → 2026-12-10 | $2,015.12 | ≈ $2,217 | 14,768 |
| Mac | *to be measured on the Mac* | — | — | — | — |
| **Total** | | | **$2,015.12 — partial, Mac missing** | **≈ $2,217** | **14,768** |

By model, Linux, 2026-12-10:

| Model | Cost (USD) | Messages |
|---|---:|---:|
| `claude-opus-5` | 1,350.03 | 10,731 |
| `claude-opus-5-5` | 657.73 | 3,868 |
| `claude-sonnet-4-5` | 7.36 | 169 |

Refresh, keeping the entries whose `workspaceKey` is this repository's path on that machine (on Linux
`/home/bgonzva/Documents/github/avznog/football-manager`; the Mac's path differs):

    npx tokscale@latest --light --group-by workspace,model --merge-worktrees --no-spinner --json

**tokscale prices tokens at API list prices**, so this is an estimate of what the same work would cost on
the API, **not what was actually paid** on a subscription; the Bedrock column adds the ≈ 10 % of its
regional (eu.) endpoints. Never `tokscale submit` or `login` to merge the machines: that uploads usage
data to a third-party server, which the owner has not agreed to.

It does not agree to the cent with `scripts/cost.mjs` (further down): the same day that script reports
**$1,973.15** for session `7054d16c` on Linux. tokscale sums priced messages per workspace, `cost.mjs`
reads each session's own running `totalCostUSD`; neither is adjusted to match the other.

## Time spent, per machine

Same rule as the cost: one row per machine, each session refreshes only its own.

| Machine | Measured | Period covered | The owner (30 min · 15 min) | Claude, main (30 · 15) | Subagents (30 · 15) |
|---|---|---|---:|---:|---:|
| Linux (`benjamingonzva`) | 2026-12-10 | 2026-09-23 → 2026-12-10 | **9.2 h** · 6.7 h, 346 msgs | **61.7 h** · 57.2 h | **29.9 h** · 29.7 h |
| Mac | *to be measured on the Mac* | — | — | — | — |
| **Total** | | | **9.2 h** · 6.7 h | **61.7 h** · 57.2 h | **29.9 h** · 29.7 h |

*Total = sum of machines, partial until the Mac row exists. The owner's hours are a union within one
machine; summing two machines may slightly overcount an hour he spent on both at once.* The Linux period
matches the git history (first commit 2026-09-23, 285 commits on 26 days).

**A minimum, like the cost above.** A row counts only the transcripts still on that machine's disk: one
deleted by Claude Code's clean-up is gone from both figures. **Time outside Claude
Code is not counted at all**: reading the app on a phone, talking to the team, a dashboard opened by hand.

**The method**, from the script's docstring: every gap between two consecutive entries of a transcript
goes to whoever held the turn. A gap ending at a message the owner sent (a typed prompt, a slash or `!`
command, a mid-turn message) is his time: reading the reply, then thinking and typing. Any other gap is
Claude's: thinking, tool calls, waiting on its own commands. A gap longer than the cut-off counts for
nobody. His time is the union across sessions, so switching between two is not counted twice; Claude's
main-session time is a plain sum; subagent time is reported apart because it runs in parallel.

Refresh:

    python3 -I ~/.local/share/claude-time/session_time.py /home/bgonzva/Documents/github/avznog/football-manager --idle 30
    python3 -I ~/.local/share/claude-time/session_time.py /home/bgonzva/Documents/github/avznog/football-manager --idle 15


**`7054d16c` re-measured 2026-11-30** (`main` at `0396bb2`, version 1.6.0, 256 commits, 248 merged pull
requests; the script now finds only that transcript on this machine, so the other rows keep their
2026-10-28 values). Originally measured on **2026-10-28**, with `main` at `509186a` (version `1.2.0`, 227 commits, 221 merged pull
requests, 108 230 lines across `.ts`/`.tsx`/`.sql`/`.css`/`.md`). The repository was created on
2026-09-22 and its first commit landed on 2026-09-23, so everything below covers the **thirty-seven
days** the script counts.

**The headline, and read the next sentence with it: $2789.93.** That is the sum of the table below: the
model tokens this project consumed, **at API list prices, on both machines**, $2260.00 on the Linux one
(`/home/bgonzva`) and $529.93 on the macOS one (`/Users/benjamingonzva`), each measured by running
`node scripts/cost.mjs` there. The rows do not share a date: `7054d16c` was read on 2026-12-03, the other
Linux rows on 2026-10-28 and the macOS ones on 2026-10-14, and nothing after those dates is in it. It is
not an invoice, nobody necessarily paid it, it is still a floor (one macOS session reports $0, see below),
and the sections after the table are not footnotes — they are the difference between this figure and what
left anyone's bank account.

**This file is re-measured every session** (decision 202, issue #232): `node scripts/cost.mjs` prints
every figure in it. It is a snapshot, and the measurement is a command precisely because a snapshot
rots.

---

## The measured figure

| session | machine | where it ran | cost (USD) |
|---|---|---|---|
| `7054d16c` | Linux | the main checkout | 1973.15 (2026-12-03) |
| `e0c60542` | macOS | the main checkout, 2026-09-22 → 2026-10-06 | 529.93 |
| `62dacd8d` | Linux | worktree `binary-spinning-hickey` | 152.34 |
| `efba1c3d` | Linux | worktree `ux-analyser` | 96.63 |
| `cbd8a8a5` | Linux | worktree `iphone-analyser` | 31.50 |
| `7dc058d6` | Linux | `tmp/football-manager` | 3.49 |
| `a677bdb5` | Linux | a `.claude/worktrees/*` agent, 2026-10-16 | 2.88 |
| `81055d9b` | Linux | `tmp/football-manager` | 0.01 |
| `1a3e8cd8` | macOS | the main checkout, 2026-10-09 → 2026-10-13 | 0.00 — **reported, not real** |
| **total** | | **9 sessions** | **2789.93** |

The Linux machine is **$2260.00 (81 %)** and the macOS machine **$529.93 (19 %)**. The macOS rows are
the 2026-10-14 run there and are carried unchanged: every refresh since ran on the Linux machine, which
can only ever measure its own.

**`1a3e8cd8` is the one figure in the table that is wrong, and it is wrong low.** Both of its
`cost-state` records say `totalCostUSD: 0` with `hasUnknownModelCost: false`, yet its transcript holds
149 `claude-opus-5-5` messages — 104 440 output tokens, 1.10 million cache writes, 11.3 million cache
reads — and three subagent worktrees. The session ran through a regional model id
(`eu.anthropic.claude-opus-5-5[1m]`), which is the likeliest reason it went unpriced, but that is
inferred, not checked. The script does not estimate a price for it, on purpose: it is an accounting,
and an invented number would be the first thing in it nobody could re-derive. Read the total as a
floor by that session's worth, which its token counts put at a small fraction of `e0c60542`'s.

The session that wrote this refresh is `7054d16c`, which *is* in the table, so its own row is the one
figure here that is stale by a few minutes: a session's `cost-state` is flushed as it goes, and the
work of writing an entry is never in the figure beside it. Previous refreshes were written by a
session with no record at all yet (`b90dfd89`, macOS, 2026-10-14, absent from the table for that
reason); a long-lived session merely under-reports its tail instead.

Divided by what it bought, which is the only form of this number that is any use when deciding
whether to spend more. **These four are the 2026-10-28 reading, on that day's total of $2214.17**; they
have not been recomputed since, because the rows above no longer share a date:

- **$9.75 per commit** (227) — the Linux machine alone was $7.42
- **$10.02 per merged pull request** (221)
- **$0.0205 per line** of committed TypeScript, SQL, CSS and Markdown — two cents
- **$59.84 per day** across the thirty-seven days — was $70.46 on 2026-10-21 and $77.20 on 2026-10-16

### Against the last snapshot, which is the only way to read the trend

The previously published combined total was **$1929.96** on 2026-10-16. This machine added
**$183.91** over the five days since, to reach $2113.87, which is **$36.78 a day** of actual spend in
that window — half the project's lifetime average of $72.89, and the reason the per-day rate fell
while the total rose.

The per-*unit* rates went the other way, and that is the thing to read: **$9.06 → $9.83 per commit**,
**$9.28 → $10.07 per merged PR**, **$0.0184 → $0.0200 per line**. Those five days bought only two
commits and two merged pull requests, so almost all of the $183.91 is work that produced no new row
in git — the watch-integration research that ended in a « no » (Strava's 10-athlete cap and its
redistribution clause, Garmin's business-use-only program, HealthKit having no server API), the
cost-refresh pass, and a long diagnosis of the match clock. **A `no` costs the same as a `yes` and
leaves no denominator behind**, which is precisely why the per-commit figure is the wrong number to
optimise and the per-day one is worth watching.

The rate per line held up better than the rate per commit because the two commits in that window were
large: the clock fix alone is 833 lines, over half of them tests.

**Measured three times on 2026-10-21, and the total never moved once.** `7054d16c` has read $1297.08
all day, through the old-app import, the supporters slice and the decisives board, while the
denominators went 215 → 218 commits and 105 444 → 106 498 lines. So the rates fell with every pass —
$9.83 → $9.79 → **$9.70** per commit — on arithmetic alone.

That is the lazy-flush behaviour described below and **not** evidence the afternoon was free. It is
also the table's one structural hole doing its worst: the session being measured is the session
running the script, so its tail is always missing, and on a long day the tail is most of the work.
Read today's three passes as one measurement with a growing denominator, and expect the next session
on this machine to absorb the difference in a single jump.

**Every comparison in this section is the Linux machine against itself**, because that is the only
machine any of these snapshots was taken on. The macOS figure cannot be split across that date: a `cost-state` record
carries no timestamp, only a running total. What can be said is that its one priced session ran from
2026-09-22 to 2026-10-06, so nearly all of its $529.93 belongs *before* the last snapshot — the
2026-10-05 figure was low by roughly that much, and the combined pace was front-loaded rather than
accelerating.

The 2026-10-05 measurement was **$747.05** over thirteen days, at `0e5b619` / `1.0.0-beta.7`, with
149 commits and 147 merged pull requests. So the nine days from there to 2026-10-14 added **$585.77**,
**53 commits** and **51 merged pull requests** — a burn of **$65.09 per day** in that window against
**$57.47 per day** before it. Set against the **$36.78 per day** of the five days since 2026-10-16,
the project's three measured windows read $57 → $65 → $37 a day: the peak was the season being
imported and shipped, not the latest work.

What those nine days bought, so the number has something to be weighed against: the thirteen-slice
cahier-des-charges rework, the owner's third and fourth backlogs, the first three matches rebuilt from
his paper sheets, the 342 real ratings recovered from the old app, `v1.0.0` and `v1.0.1` shipped,
production becoming the team's real season, and the eighteen championship fixtures imported from the
FSGT.

### 2026-10-27: the total moved again, and the per-day rate keeps falling

**$2113.87 → $2214.17**, the Linux machine adding **$100.30** over the six days since 2026-10-21. In
that window `main` gained **six commits and five merged pull requests**, so the per-unit rates drifted
up a little — $9.70 → **$9.89** per commit — while **per day fell to $61.50** from $70.46, and from
$77.20 on 2026-10-16.

That per-day fall is the only line in this file that has moved in one direction every time it has been
measured, and it is worth more than the total: the denominator is calendar days, which keep arriving
whether or not anybody works, so a falling figure means the project is being *finished* rather than
abandoned — the work per day is getting cheaper against a season that is now thirty-six days long.

The last three snapshots on this machine, as a sanity check on everything above: **$1583.94 → $1583.94
→ $1684.24**. The middle one is the lazy flush described below, measured three times on one afternoon
and never moving; it caught up in this reading, which is what that note predicted it would do.

**Re-measured 2026-10-28: the total held at $2214.17** while `main` gained a commit and a merged pull
request, so the rates eased a hair ($9.89 → $9.84 per commit). The lazy flush again — `7054d16c` has
read $1397.39 since yesterday — and the same caveat as every same-session reading: the session being
measured is the one running the script, so its tail is missing and on a long day the tail is most of
the work.

### 2026-10-28, second pass: the total held, the per-day rate fell again

**$2214.17 still**, the Linux machine unmoved at $1684.24 while `main` gained two commits, two merged
pull requests and 668 lines. So the rates eased once more — **$9.84 → $9.75 per commit**, and **$61.50
→ $59.84 per day** as the thirty-seventh day arrived. The lazy flush described below is why the total
does not budge within a session; the tail of this one is, as always, missing from it.

**Per day has now fallen at every single reading**: $77.20 → $70.46 → $61.50 → $59.84. It is the one
figure in this file whose denominator arrives whether or not anybody works, which is exactly what makes
it the honest one: a project being finished gets cheaper per day, and a project being abandoned gets
cheaper faster. The per-commit figure cannot tell those apart.

**GitHub Actions is also worth a glance this pass: 516 runs, ~1 772 minutes**, up from ~1 607 six days
ago. Still free because the repository is public, and still the number that becomes the bill the day it
is not — now **88 %** of a 2 000-minute monthly allowance rather than 80 %. Two new `workflow_dispatch`
jobs (decision 216) add to this only when somebody presses the button.

**Re-measured 2026-11-04 on this machine: $1801.28 for Linux**, up from $1684.24 a week earlier, so
**$2331.21 combined** with the macOS $529.93 still carried from 2026-10-14. 232 commits, 225 merged pull
requests, 108 749 lines, 44 days — $40.94 a day for this machine, still falling every reading.

**Re-measured 2026-11-12: $1810.31 for Linux**, so **$2340.24 combined** with the macOS $529.93 carried
from 2026-10-14. 235 commits, 51 days — $35.50 a day for this machine, falling again.

### How to re-derive it rather than trusting this file

```bash
node scripts/cost.mjs     # on each machine, then add the totals
```

Claude Code writes a `cost-state` record into its own transcript as it goes. Each one carries a
running `totalCostUSD` for that session and a `hasUnknownModelCost` flag; **all nine sessions
report `false`**, which is what makes the figure an accounting rather than an estimate — no message
was priced at a rate the tool did not know. `1a3e8cd8` shows that the flag is not the whole story: a
session can report `false` and still record nothing.

The script exists because that record has one trap in it, and it is the kind that produces a confident
wrong number. `totalCostUSD` is **cumulative** and is rewritten through the session, so the **last**
record per `sessionId` is the session's cost and summing every record double-counts wildly. And a
session is filed under the directory it ran in — five transcript directories match this project, the
main checkout, three `.claude/worktrees/*` and `tmp/football-manager` — so a glob over
`~/.claude/projects/*football-manager*` is the right instrument and `ls` on one directory is not.
The glob starts from the **home directory, not a literal**: the first version of the script
hard-coded `/home/bgonzva`, and on the macOS machine it would have found no transcript at all and
printed **$0.00** with every appearance of a measurement.

### Where the tokens went, which is the interesting part

| | Linux | macOS | both |
|---|---|---|---|
| output | 9 400 677 | 3 839 367 | 13 240 044 |
| cache write | 122 400 604 | 15 627 673 | 138 028 277 |
| cache read | 2 291 131 026 | 638 846 352 | 2 929 977 378 |
| input, uncached | 22 902 | 12 432 | 35 334 |

The **Linux column is an October 2026 run**, all four rows, and has not been refreshed since. The **macOS column is the 2026-10-14
measurement**, carried over and not re-derived, because only the machine the script runs on can be
measured.

These count the sessions' own transcripts and **not their subagents'**, which Claude Code files under
`<session>/subagents/` where the script's glob does not reach (twenty of them on macOS alone). The
dollar figures are each session's own running total, which is believed — not checked — to include its
subagents, so the token table is the smaller of the two measurements and should not be priced by hand
to second-guess the dollar one.

**Uncached input is 0.0013 % of all input.** Essentially every request read its context from the
prompt cache instead of paying full rate for it, and that is the single reason the total is $2114 and
not several times that: a cache read costs a fraction of a fresh input token, and this project read
2.61 **billion** of them against 124 million written. The practical consequence for anyone working
here is that **long sessions are cheap and cold starts are not** — the expensive act is
re-establishing context, not continuing to use it.

Cache **writes** are the line that moved most since 2026-10-16 — 68.0 → 108.9 million on this
machine, up 60 % while output rose 9 %. A cache write is what a *new* or *re-established* context
costs, so that ratio is the compaction and the fresh subagents of the last five days showing up in
the bill. It is the same lesson from the other side.

Output is the other half of the bill and it is the half that correlates with work actually done: 12.4
million output tokens, across 16 711 assistant messages (10 502 on Linux today, 6 209 on macOS on
2026-10-14).

---

## What this number does not include

### 1. A machine that has not run the script

`COORDINATION.md` exists because **more than one session works this repository, sometimes on
machines that cannot see each other at all.** Transcripts are local, so each machine's `cost-state`
records exist only on that machine, and the script can only ever print **its own machine's** share.

Both known machines are now in the table — the macOS one was added on 2026-10-14 by running the
script there. **A refresh from one machine must keep the other machine's last figure** and say how
old it is, rather than drop it: replacing the whole table with one machine's output would quietly
take $529.93 or $2260.00 off the headline. If a third machine ever works here, it is absent until it
runs the script.

### 2. A subscription is not a bill

`totalCostUSD` is computed from token counts at **API list prices**. If the work was done under a
Claude subscription rather than API billing, that money was never charged — the real outlay was the
subscription fee for the period, and $2789.93 is then better read as *what this project would have
cost at list prices*, which is a useful number for a different question (is this worth automating,
what would it cost someone else) and the wrong one for « what did I spend ».

**This file cannot tell which case applies**, because the transcript records the computed cost either
way. Check the billing mode, and if it is a subscription, the honest total is
the pro-rated fee for the period.

### 3. Time

No hour is priced here, on either side. The hours Claude Code's transcripts can see are in « Time spent,
per machine » above; reviewing on a phone, testing beside a pitch and deciding are not, and they are the
input this file is least able to measure.

---

## Infrastructure — on the owner's VPS since 2026-12-02

Rewritten 2026-12-25, after the move off Vercel and Neon (decisions 241 to 243). **« Owner to fill in »
means nobody has written the figure down anywhere in this repository**: no session can read these bills, and
an invented number would be worse than a blank.

| Item | What it is | Cost |
|---|---|---|
| The OVH VPS | runs production, dev and the shared Postgres and Caddy. **Shared**: `vps-infra` owns it and lawyer-crm runs on it too | **Owner to fill in**: the monthly price, and the share to count here |
| GitHub Actions | checks, image builds, rollouts, the manual jobs | **$0**: standard runners are free for a public repository |
| GitHub Container Registry | the app and migrate images | *not verified*: free if the packages are public, which this session could not read |
| Google Drive | the nightly encrypted backups (decision 243); the first was 168 kB | **Owner to fill in**: $0 if it fits in storage he already has |
| OpenRouter | the model behind the « équipe type », pay per call | **Owner to fill in**: nothing if `PROD_OPENROUTER_API_KEY` is still unset, as it was on 2026-12-02 |
| The domain | `bgonzva.fr`, at Gandi, shared with his other projects | **Owner to fill in**: attributed here at zero by convention |
| TLS certificates | Let's Encrypt, through Caddy | $0 |
| The FSGT's site | read without an account, at most once per page per 12 h | $0 |

**GitHub Actions, measured 2026-12-25** by `scripts/cost.mjs`: **706 workflow runs**, averaging about 215 s,
so roughly **2 530 minutes** since the project began (516 runs and ~1 772 minutes on 2026-10-28). The
repository is still public, checked the same day. If it were made private, those minutes would count against
the account's monthly allowance.

### Retired: Vercel and Neon, until 2026-12-02

- **Vercel was $0**, on the `hobby` plan, read from its API in October. The project is paused.
- **Neon's plan was never verified**: that needed an API key no session had. It still holds a frozen copy of
  the data as of the switch. **Owner to confirm** that it bills nothing, or delete it.

`scripts/cost.mjs` still prints a « Vercel plan » line and a note about Neon's plan. Both describe the old
hosting; ignore them.

---

## Keeping this file honest

It is a snapshot, like `COORDINATION.md`'s `## NOW` and unlike the rest of `docs/`, and it will rot
the same way. Three rules, and the first is now in `CLAUDE.md`'s definition of done:

1. **Refresh it every session.** The owner asked for the cost to be known and current (issue #232,
   decision 202). A session that changed anything runs the script and updates **its own machine's
   rows** in this file, keeping the other machine's last figures and their date.
2. **Run `node scripts/cost.mjs`, do not edit the number.** Every figure above is either that
   script's output or arithmetic on one, which is why the script is in the repository rather than in
   somebody's shell history.
3. **Date the measurement, name the commit it was taken at, and keep the previous snapshot's
   figures.** A cost without a denominator — 227 commits, thirty-seven days — says nothing at all, and a
   cost without its predecessor says nothing about where it is going.
