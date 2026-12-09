/**
 * The FSGT Île-de-France's pages, read (decision 245). Pure: a page's HTML in, plain objects out — no
 * network, no database, no clock. `fetch.ts` downloads and decodes; this reads.
 *
 * The site (footfsgtidf.org) is old server-rendered PHP with a fixed layout, the same on a team's
 * calendar (`calendriers.php?e=`), a group's (`calendriers.php?g=`), a cup draw and an archived group
 * (`archive_cal.php?g=`), so one row reader serves them all:
 *
 * - a **match** is an innermost table row with a date (`22/09/2026`, or `20-10-2025` in the archives),
 *   the home team, a « / » cell, the away team, then the score, the ground and time, or « EXEMPT »;
 *   cup draws add a tie number (« n° 31 ») before the date;
 * - the **competition** a match belongs to is the last `titrecalendrier` heading above it
 *   (« CHAMPIONNAT - JOURNEE N°1 », « COUPE ILE DE FRANCE - 32e DE FINALE - BRONZE »);
 * - a team's **FSGT id** is the `annuaire.php?e=` link on its name (the live pages only: the archives
 *   print bare names, which is why they are matched by name);
 * - the **standings** are the table after « CLASSEMENT », read with the column labels of its own header
 *   (an 11-a-side group has columns a 7-a-side one does not) and never recomputed: the FSGT's points
 *   carry bonuses and penalties this app knows nothing about.
 */

export type FsgtTeamRef = { name: string; fsgtId: number | null };

/** « 5 - 0F », « 4P - 3 »: F is a forfeit, P a penalty (the « F » and « Pe » columns of the table). */
export type FsgtMark = "F" | "P" | null;

export type FsgtResult =
  | { kind: "played"; home: number; away: number; homeMark: FsgtMark; awayMark: FsgtMark; raw: string }
  | { kind: "exempt" }
  | { kind: "scheduled"; venue: string | null };

export type FsgtMatch = {
  /** The heading above it, as the FSGT writes it. */
  competition: string;
  /** « n° 31 » in a cup draw, null elsewhere. */
  tieNumber: string | null;
  /** ISO day, `YYYY-MM-DD`. */
  date: string;
  home: FsgtTeamRef;
  away: FsgtTeamRef;
  result: FsgtResult;
};

export type FsgtStandingRow = {
  rank: number;
  team: string;
  points: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  diff: string;
  /** Every column as the FSGT labels it (« F », « Pe », « B/P », « UA »…), for the wide view. */
  columns: { label: string; value: string }[];
};

export type FsgtCalendarPage = {
  /** « LES 7 ORTEILS DE LA MAIN », « FOOT A 7 - MARDI - Groupe B ». */
  title: string | null;
  matches: FsgtMatch[];
  standings: FsgtStandingRow[] | null;
};

/* -------------------------------------------------------------------------- */
/* Text                                                                       */
/* -------------------------------------------------------------------------- */

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  eacute: "é",
  egrave: "è",
  ecirc: "ê",
  agrave: "à",
  acirc: "â",
  ccedil: "ç",
  ocirc: "ô",
  ucirc: "û",
  ugrave: "ù",
  icirc: "î",
  iuml: "ï",
  euml: "ë",
  deg: "°",
  laquo: "«",
  raquo: "»",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/** The visible text of an HTML fragment, whitespace collapsed. */
export function textOf(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

/**
 * The table rows, with where they start, and their `<td>` cells (raw HTML).
 *
 * A row runs from one `<tr>` to the next `<tr>`, its own `</tr>` or the end of its table, whichever
 * comes first: the archives leave some rows unclosed, and a pattern that waited for `</tr>` skipped the
 * first six lines of an archived table. Nested tables do not matter here, since a row's cells are
 * read up to the first boundary.
 */
function rowsOf(html: string): { at: number; cells: string[] }[] {
  const rows: { at: number; cells: string[] }[] = [];
  const starts = [...html.matchAll(/<tr\b[^>]*>/gi)];
  starts.forEach((start, index) => {
    const from = (start.index ?? 0) + start[0].length;
    const nextRow = index + 1 < starts.length ? starts[index + 1]!.index! : html.length;
    let body = html.slice(from, nextRow);
    const end = body.search(/<\/tr>|<\/table>/i);
    if (end !== -1) body = body.slice(0, end);
    const cells = [...body.matchAll(/<td\b[^>]*>([\s\S]*?)(?=<\/td>|<td\b|$)/gi)].map((cell) => cell[1]!);
    rows.push({ at: start.index ?? 0, cells });
  });
  return rows;
}

const DATE = /^(\d{2})[/-](\d{2})[/-](\d{4})$/;

function isoDay(text: string): string | null {
  const match = DATE.exec(text);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}

function teamRef(cellHtml: string): FsgtTeamRef {
  const link = /annuaire\.php\?e=(\d+)/.exec(cellHtml);
  return { name: textOf(cellHtml), fsgtId: link ? Number(link[1]) : null };
}

/* -------------------------------------------------------------------------- */
/* Scores                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * The last cell of a match row: a score once it is played, the ground and time before, « EXEMPT »
 * for a bye. « Choisy n°23 A - 19h45 » has a dash too, so a score is only what matches two numbers
 * with an optional F or P each.
 */
export function parseScore(text: string): FsgtResult {
  const clean = text.replace(/\s+/g, " ").trim();
  const score = /^(\d+)\s*([FP]?)\s*-\s*(\d+)\s*([FP]?)$/i.exec(clean);
  if (score) {
    const mark = (value: string): FsgtMark => (value ? (value.toUpperCase() as "F" | "P") : null);
    return {
      kind: "played",
      home: Number(score[1]),
      away: Number(score[3]),
      homeMark: mark(score[2]!),
      awayMark: mark(score[4]!),
      raw: clean,
    };
  }
  if (/^EXEMPT$/i.test(clean)) return { kind: "exempt" };
  return { kind: "scheduled", venue: clean.length > 0 ? clean : null };
}

/* -------------------------------------------------------------------------- */
/* Calendar pages: a team, a group, a cup draw, an archived group             */
/* -------------------------------------------------------------------------- */

export function parseCalendarPage(html: string): FsgtCalendarPage {
  const headings = [...html.matchAll(/class="titrecalendrier"[^>]*>([\s\S]*?)<\/div>/gi)].map(
    (match) => ({ at: match.index ?? 0, text: textOf(match[1]!) }),
  );
  const headingAt = (at: number) => {
    let current = "";
    for (const heading of headings) {
      if (heading.at > at) break;
      current = heading.text;
    }
    return current;
  };

  const matches: FsgtMatch[] = [];
  for (const row of rowsOf(html)) {
    const texts = row.cells.map(textOf);
    const slash = texts.indexOf("/");
    if (slash < 2 || slash + 2 >= texts.length) continue;
    const dateIndex = texts.findIndex((text) => isoDay(text) !== null);
    if (dateIndex === -1 || dateIndex > slash - 2) continue;
    const tie = texts.slice(0, dateIndex).find((text) => /^n°\s*\d+/i.test(text)) ?? null;
    matches.push({
      competition: headingAt(row.at),
      tieNumber: tie,
      date: isoDay(texts[dateIndex]!)!,
      home: teamRef(row.cells[slash - 1]!),
      away: teamRef(row.cells[slash + 1]!),
      result: parseScore(texts[slash + 2] ?? ""),
    });
  }

  return { title: titleOf(html), matches, standings: standingsOf(html) };
}

/** The page's own name: the text just before « version imprimable » (or, in the archives, the ► link). */
function titleOf(html: string): string | null {
  const text = textOf(html);
  for (const marker of ["version imprimable", "► Aller directement aux Classements", "Aller directement aux Classements"]) {
    const at = text.indexOf(marker);
    if (at <= 0) continue;
    const before = text.slice(0, at).replace(/[►◄|\s]+$/u, "").trim();
    const parts = before.split(/\s{2,}|ACCES RESERVE/);
    const last = parts[parts.length - 1]?.trim();
    if (last) return last.slice(-120).replace(/^.*ACCES RESERVE\s*/, "").trim() || null;
  }
  return null;
}

function standingsOf(html: string): FsgtStandingRow[] | null {
  const at = html.search(/CLASSEMENT/);
  if (at === -1) return null;
  const rows = rowsOf(html.slice(at));
  const headerIndex = rows.findIndex((row) => {
    const texts = row.cells.map(textOf);
    return texts.includes("Equipe") && texts.includes("PTS");
  });
  if (headerIndex === -1) return null;
  const labels = rows[headerIndex]!.cells.map(textOf);
  const column = (label: string) => labels.indexOf(label);

  const standings: FsgtStandingRow[] = [];
  for (const row of rows.slice(headerIndex + 1)) {
    const texts = row.cells.map(textOf);
    if (texts.length !== labels.length || !/^\d+$/.test(texts[0] ?? "")) {
      if (standings.length > 0) break;
      continue;
    }
    const number = (label: string) => Number(texts[column(label)] ?? "0") || 0;
    standings.push({
      rank: Number(texts[0]),
      team: texts[column("Equipe")] ?? "",
      points: number("PTS"),
      played: number("J"),
      won: number("G"),
      drawn: number("N"),
      lost: number("P"),
      goalsFor: number("But+"),
      goalsAgainst: number("But-"),
      diff: texts[column("Diff")] ?? "",
      columns: labels.slice(2).map((label, index) => ({ label, value: texts[index + 2] ?? "" })),
    });
  }
  return standings.length > 0 ? standings : null;
}

/* -------------------------------------------------------------------------- */
/* The Challenge d'Automne's IDF ranking                                      */
/* -------------------------------------------------------------------------- */

export type FsgtChallengeRank = {
  rank: number;
  /** Which knockout the rank qualifies for, by the page's own thresholds. */
  cup: "OR" | "ARGENT" | "BRONZE" | null;
  /** « 09/12/2026 à 09h » — when the FSGT computed it. */
  validatedOn: string | null;
};

export type FsgtChallengeTable = {
  rows: { rank: number; team: string }[];
  /** The page's own thresholds: the last rank of OR, and the ranges of ARGENT and BRONZE. */
  cups: { cup: "OR" | "ARGENT" | "BRONZE"; from: number; to: number }[];
  validatedOn: string | null;
};

/** The whole IDF ranking of `classement_chal.php`, names without their « (75) ». */
export function parseChallengeTable(html: string): FsgtChallengeTable {
  const text = textOf(html);
  const validated = /valid[ée]s le ([0-9/]+ à [0-9h]+)/i.exec(text);
  const rows: FsgtChallengeTable["rows"] = [];
  for (const row of rowsOf(html)) {
    const texts = row.cells.map(textOf);
    if (!/^\d+$/.test(texts[0] ?? "") || !texts[1]) continue;
    rows.push({ rank: Number(texts[0]), team: texts[1].replace(/\(\d+\)\s*$/, "").trim() });
  }
  const cups: FsgtChallengeTable["cups"] = [];
  const first = /Les (\d+) premi[èe]res [ée]quipes sont qualifi[ée]es pour le coupe IDF OR/i.exec(text);
  if (first) cups.push({ cup: "OR", from: 1, to: Number(first[1]) });
  for (const cup of ["ARGENT", "BRONZE"] as const) {
    const range = new RegExp(
      `de la (\\d+)e à la (\\d+)e place sont qualifi[ée]es pour la coupe IDF ${cup}`,
      "i",
    ).exec(text);
    if (range) cups.push({ cup, from: Number(range[1]), to: Number(range[2]) });
  }
  return { rows, cups, validatedOn: validated?.[1] ?? null };
}

/** One team's line of the ranking, found by normalized name, or null. */
export function challengeRankOf(
  table: FsgtChallengeTable,
  teamName: string,
  normalize: (name: string) => string,
): FsgtChallengeRank | null {
  const wanted = normalize(teamName);
  const row = table.rows.find((candidate) => normalize(candidate.team) === wanted);
  if (!row) return null;
  const cup = table.cups.find((range) => row.rank >= range.from && row.rank <= range.to)?.cup ?? null;
  return { rank: row.rank, cup, validatedOn: table.validatedOn };
}

/** `parseChallengeTable` then `challengeRankOf`, in one call. */
export function parseChallengeRank(
  html: string,
  teamName: string,
  normalize: (name: string) => string,
): FsgtChallengeRank | null {
  return challengeRankOf(parseChallengeTable(html), teamName, normalize);
}

/* -------------------------------------------------------------------------- */
/* An archived season's index                                                 */
/* -------------------------------------------------------------------------- */

export type FsgtArchiveGroup = { id: number; label: string };

/**
 * The 7-a-side groups of one archived season (`archive.php?s=`): every `archive_cal.php?g=` between
 * the « FOOTBALL A 7 » heading and the next sport's heading, labelled with the day it is listed under.
 */
export function parseArchiveIndex(html: string): FsgtArchiveGroup[] {
  const start = html.search(/class="Tarchive"[^>]*>\s*FOOTBALL A 7/i);
  if (start === -1) return [];
  const rest = html.slice(start + 20);
  const next = rest.search(/class="Tarchive"[^>]*>\s*(?!&nbsp;)[A-Z]/);
  const section = next === -1 ? rest : rest.slice(0, next);

  const groups: FsgtArchiveGroup[] = [];
  const seen = new Set<number>();
  const marks = [...section.matchAll(/class="Tarchivejj"[^>]*>([\s\S]*?)<\/td>|OPTION\s+VALUE\s*=\s*"archive_cal\.php\?g=(\d+)"\s*>([^<]*)/gi)];
  let day = "";
  for (const mark of marks) {
    if (mark[1] !== undefined) {
      day = textOf(mark[1]);
      continue;
    }
    const id = Number(mark[2]);
    if (seen.has(id)) continue;
    seen.add(id);
    const label = textOf(mark[3] ?? "").replace(/^-\s*/, "");
    groups.push({ id, label: day ? `${day} · ${label}` : label });
  }
  return groups;
}

/**
 * The archived seasons the FSGT offers (`archive.php`): `{ id: 21, label: "2025/26" }`. 2020/21 is not
 * among them — the season Covid stopped.
 */
export function parseArchiveSeasons(html: string): { id: number; label: string }[] {
  const seasons: { id: number; label: string }[] = [];
  for (const match of html.matchAll(/href="archive\.php\?s=(\d+)"[^>]*>\s*Saison\s*(\d{2})\/(\d{2})/gi)) {
    const start = 2000 + Number(match[2]);
    if (!seasons.some((season) => season.id === Number(match[1]))) {
      seasons.push({ id: Number(match[1]), label: `${start}/${match[3]}` });
    }
  }
  return seasons;
}

/** « 2025/26 » for a season whose matches start in the autumn of 2025, from the first match's date. */
export function seasonOf(matches: readonly Pick<FsgtMatch, "date">[]): string | null {
  const first = [...matches].map((match) => match.date).sort()[0];
  if (!first) return null;
  const year = Number(first.slice(0, 4));
  const start = Number(first.slice(5, 7)) >= 8 ? year : year - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}

/* -------------------------------------------------------------------------- */
/* The cups' indexes: where each knockout stage's page is                     */
/* -------------------------------------------------------------------------- */

export type FsgtCupStageLink = {
  /** As the FSGT labels it: « 32e DE FINALE - BRONZE », « COUPE 75 - Conso 16es de finale ». */
  label: string;
  groupId: number;
  /** « FSGT 75 » for a departmental cup, null for the regional one. */
  committee: string | null;
};

/**
 * The regional cup's common phase (`affi_creg.php?s=1`): every « Afficher » link of a stage, with the
 * label of its row (« 32e DE FINALE - BRONZE »). Later stages appear on the same page as they are drawn.
 */
export function parseRegionalCupIndex(html: string): FsgtCupStageLink[] {
  const links: FsgtCupStageLink[] = [];
  for (const match of html.matchAll(/<a[^>]+href="calendriers\.php\?g=(\d+)"[^>]*>\s*(?:&nbsp;)*\s*Afficher/gi)) {
    const before = html.slice(0, match.index);
    const cells = [...before.matchAll(/class="Tarchivejj"[^>]*>([\s\S]*?)<\/td>/gi)];
    const label = cells.length > 0 ? textOf(cells[cells.length - 1]![1]!) : "";
    if (/DE FINALE|FINALE|DEMI|QUART|HUITI|CADRAGE/i.test(label)) {
      links.push({ label, groupId: Number(match[1]), committee: null });
    }
  }
  return links;
}

/**
 * The departmental cups (`affi_cdep.php?s=1`): one dropdown per committee (« FSGT 75 »), an option per
 * stage (« ---- COUPE 75 - 16es de finale »).
 */
export function parseDepartmentalCupIndex(html: string): FsgtCupStageLink[] {
  const links: FsgtCupStageLink[] = [];
  let committee: string | null = null;
  for (const match of html.matchAll(/class="Tarchivejj"[^>]*>([\s\S]*?)<\/td>|OPTION\s+VALUE\s*=\s*"calendriers\.php\?g=(\d+)"\s*>([^<]*)/gi)) {
    if (match[1] !== undefined) {
      const name = textOf(match[1]);
      if (name) committee = name;
      continue;
    }
    links.push({ label: textOf(match[3] ?? "").replace(/^-+\s*/, ""), groupId: Number(match[2]), committee });
  }
  return links;
}
