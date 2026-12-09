/**
 * Imports the FSGT Île-de-France's archived 7-a-side matches into `fsgt_archive_matches` (decision 245),
 * so an opponent's past seasons can be shown on his page, found by name.
 *
 * ```bash
 *   DATABASE_URL='…' npx tsx --conditions=react-server scripts/import-fsgt-archives.mts            # dry run, the last archived season
 *   … --season 21                       # one season (the FSGT's id: 21 is 2025/26)
 *   … --all                             # every archived season, from 2006/07 (about 1.5 h)
 *   … --max-groups 3                    # a smoke test
 *   … --commit                          # write
 *   … --commit --production             # write to production (`football_prod`)
 * ```
 *
 * ## What it does
 *
 * By default it imports **only the last archived season** — the owner: « we only need the archive of the
 * last season, so 2025-2026 » (2026-12-09). `--season` picks others, `--all` takes every one.
 *
 * For each archived season (`archive.php`, from 2006/07; 2020/21 does not exist), it reads the index of
 * its groups, keeps the 7-a-side ones, downloads each group page **one a second**
 * (`lib/fsgt/fetch.ts`), and inserts every match with two named teams. A bye (« EXEMPT ») is skipped.
 * The whole archive is a few thousand pages, so a full run takes about two hours: it is meant to be
 * run once, and again with `--season <new>` when a season is archived.
 *
 * ## Idempotent
 *
 * A group already in the table is skipped without being downloaded again, so an interrupted run
 * picks up where it stopped. A row is unique on `(group, day, home, away)`, so a re-read group never
 * duplicates.
 *
 * ## Safety
 *
 * It only writes `fsgt_archive_matches`, public results that belong to no team. It refuses production
 * without `--production`. It prints counts and the FSGT's own group labels, never a credential.
 */

// Must come first: nothing below may read `process.env` before `.env.local` is loaded.
import "../db/load-env";

import postgres from "postgres";

import { fetchFsgtPage } from "../lib/fsgt/fetch.js";
import { normalizeTeamName } from "../lib/fsgt/normalize.js";
import { parseArchiveIndex, parseArchiveSeasons, parseCalendarPage } from "../lib/fsgt/parse.js";
import { FSGT_BASE, fsgtArchiveGroupUrl, fsgtArchiveIndexUrl } from "../lib/fsgt/urls.js";

function refuse(message: string): never {
  console.error(`ABANDON : ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const commit = args.includes("--commit");
const production = args.includes("--production");
const valueOf = (flag: string) => {
  const index = args.indexOf(flag);
  return index === -1 ? null : (args[index + 1] ?? null);
};
const onlySeasons = args.flatMap((arg, index) => (arg === "--season" ? [Number(args[index + 1])] : []));
const maxGroups = valueOf("--max-groups") ? Number(valueOf("--max-groups")) : Infinity;

const url = process.env.DATABASE_URL;
if (!url) refuse("DATABASE_URL n'est pas défini.");
// Production is reached as its own roles (`football_prod_app` / `_owner`, through CI's tunnel); a local
// database may well be called football_prod too, so the role, not the name, is what says production.
if (/:\/\/football_prod_(app|owner)[:@]/.test(url) && commit && !production) {
  refuse("Cette base est la PRODUCTION. Ajoute --production pour l'écrire.");
}

const sql = postgres(url, { max: 1 });
console.log(`archives  ${commit ? "ÉCRITURE (--commit)" : "simulation — rien ne sera écrit"}`);

const home = await fetchFsgtPage(`${FSGT_BASE}/archive.php`);
if (!home.ok) refuse(`La page des archives n'a pas répondu (${home.reason}).`);
let seasons = parseArchiveSeasons(home.html);
if (onlySeasons.length > 0) seasons = seasons.filter((season) => onlySeasons.includes(season.id));
else if (!args.includes("--all")) seasons = seasons.slice(-1);
if (seasons.length === 0) refuse("Aucune saison d'archive à lire.");

const done = new Set(
  ((await sql`select distinct group_id as "groupId" from fsgt_archive_matches`) as unknown as { groupId: number }[]).map(
    (row) => row.groupId,
  ),
);

let pages = 0;
let inserted = 0;
let read = 0;
let failed = 0;

for (const season of seasons) {
  const index = await fetchFsgtPage(fsgtArchiveIndexUrl(season.id));
  if (!index.ok) {
    console.log(`saison    ${season.label}: index illisible (${index.reason})`);
    failed++;
    continue;
  }
  const groups = parseArchiveIndex(index.html);
  let seasonRead = 0;
  let seasonInserted = 0;
  let seasonSkipped = 0;

  for (const group of groups) {
    if (pages >= maxGroups) break;
    if (done.has(group.id)) {
      seasonSkipped++;
      continue;
    }
    const page = await fetchFsgtPage(fsgtArchiveGroupUrl(group.id));
    pages++;
    if (!page.ok) {
      failed++;
      continue;
    }
    const rows = parseCalendarPage(page.html)
      .matches.filter((match) => match.result.kind !== "exempt")
      .filter((match) => match.home.name && match.away.name && !/^EXEMPT$/i.test(match.home.name) && !/^EXEMPT$/i.test(match.away.name))
      .map((match) => ({
        season: season.label,
        group_id: group.id,
        group_label: group.label,
        competition: match.competition,
        played_on: match.date,
        home: match.home.name,
        away: match.away.name,
        home_norm: normalizeTeamName(match.home.name),
        away_norm: normalizeTeamName(match.away.name),
        score_raw: match.result.kind === "played" ? match.result.raw : null,
        home_goals: match.result.kind === "played" ? match.result.home : null,
        away_goals: match.result.kind === "played" ? match.result.away : null,
      }));
    seasonRead += rows.length;
    if (commit && rows.length > 0) {
      const result = await sql`
        insert into fsgt_archive_matches ${sql(rows)}
        on conflict (group_id, played_on, home_norm, away_norm) do nothing
      `;
      seasonInserted += result.count;
    }
  }

  read += seasonRead;
  inserted += seasonInserted;
  console.log(
    `saison    ${season.label}: ${groups.length} groupes à 7, ${seasonSkipped} déjà importés, ` +
      `${seasonRead} matchs lus${commit ? `, ${seasonInserted} ajoutés` : ""}`,
  );
  if (pages >= maxGroups) break;
}

await sql.end();
console.log(
  `\narchives  ${pages} pages lues, ${read} matchs${commit ? `, ${inserted} ajoutés` : ""}, ${failed} échecs.` +
    (commit ? "" : " Simulation : relance avec --commit."),
);
