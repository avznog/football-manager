/**
 * Which team a script in `scripts/` works on: `--team <slug>`, or the `TEAM_SLUG` environment variable
 * (decision 236).
 *
 * Every script that reads or writes a team's data names its team by slug, because a database may hold
 * more than one. Before this, `push-match-to-old-app.mts` picked « the latest finished match » across
 * **every** team and mapped its players onto the old app by first name — so a second team's Sunday
 * would have been pushed into this team's `info-radarlocal`, under this team's players' names. Several
 * other scripts matched names against every member of every team, or refused outright when there was
 * more than one team.
 *
 * The parsing is pure and lives here, under `lib/`, so `vitest` collects its test; the lookup takes the
 * script's own `postgres` client, since every script here has one.
 */

import type { Sql } from "postgres";

export type TeamSlugChoice =
  | { ok: true; slug: string; source: "--team" | "TEAM_SLUG" | "défaut" }
  | { ok: false; message: string };

const MISSING =
  "Aucune équipe désignée. Passe --team <slug> (ou TEAM_SLUG=<slug>) : ce script ne travaille que " +
  "sur les données d'une seule équipe.";

/**
 * `--team <slug>`, `--team=<slug>` or `TEAM_SLUG`, else `fallback` when the script has a documented
 * default (the local demo team), else a refusal.
 *
 * A `--team` with nothing after it, or with the next flag after it, is an error and never a silent
 * fall back: « --team --commit » must not quietly mean « the default team, for real ». A flag and an
 * environment variable that disagree are refused too, rather than one silently winning — in CI the
 * variable is set for the whole step, and a hand-typed `--team` beside it means somebody is confused.
 */
export function teamSlugFrom(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  fallback?: string,
): TeamSlugChoice {
  let fromFlag: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    let value: string | undefined;
    if (arg === "--team") value = argv[i + 1];
    else if (arg.startsWith("--team=")) value = arg.slice("--team=".length);
    else continue;
    const slug = value?.trim();
    if (!slug || slug.startsWith("--")) {
      return { ok: false, message: "--team attend le slug d'une équipe, par exemple --team as-dimanche." };
    }
    if (fromFlag !== null && fromFlag !== slug) {
      return { ok: false, message: `--team est donné deux fois (« ${fromFlag} », « ${slug} »).` };
    }
    fromFlag = slug;
  }

  const fromEnv = env.TEAM_SLUG?.trim() || null;
  if (fromFlag && fromEnv && fromFlag !== fromEnv) {
    return {
      ok: false,
      message: `--team « ${fromFlag} » et TEAM_SLUG « ${fromEnv} » désignent deux équipes différentes.`,
    };
  }
  if (fromFlag) return { ok: true, slug: fromFlag, source: "--team" };
  if (fromEnv) return { ok: true, slug: fromEnv, source: "TEAM_SLUG" };
  if (fallback) return { ok: true, slug: fallback, source: "défaut" };
  return { ok: false, message: MISSING };
}

/** `teamSlugFrom` over this process, aborting through the script's own `refuse`. */
export function teamSlugOrRefuse(refuse: (message: string) => never, fallback?: string): string {
  const choice = teamSlugFrom(process.argv.slice(2), process.env, fallback);
  if (!choice.ok) refuse(choice.message);
  return choice.slug;
}

export type ScriptTeam = { id: string; name: string; slug: string };

/**
 * The team behind a slug, or the script's `refuse`. The refusal says how many teams the database
 * holds but does not list their slugs: these scripts run in the logs of a public repository.
 */
export async function teamOrRefuse(
  sql: Sql,
  slug: string,
  refuse: (message: string) => never,
): Promise<ScriptTeam> {
  const rows = (await sql`
    select id, name, slug from teams where slug = ${slug}
  `) as unknown as ScriptTeam[];
  const team = rows[0];
  if (!team) {
    const [{ n }] = (await sql`select count(*)::int as n from teams`) as unknown as [{ n: number }];
    refuse(`Aucune équipe « ${slug} » dans cette base (${n} équipe${n > 1 ? "s" : ""} en tout).`);
  }
  return team;
}
