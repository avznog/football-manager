/**
 * The FSGT Île-de-France's addresses (decision 245). `footidf.fr`, used for the October import, is now
 * a hosting placeholder; `footfsgtidf.org` serves the same pages with the same ids.
 */

export const FSGT_BASE = "https://www.footfsgtidf.org";

export const fsgtTeamUrl = (teamId: number) => `${FSGT_BASE}/calendriers.php?e=${teamId}`;
export const fsgtGroupUrl = (groupId: number) => `${FSGT_BASE}/calendriers.php?g=${groupId}`;
/** The Challenge d'Automne's IDF ranking: which knockout (Or, Argent, Bronze) a rank qualifies for. */
export const FSGT_CHALLENGE_URL = `${FSGT_BASE}/classement_chal.php?S=1`;
export const fsgtArchiveIndexUrl = (season: number) => `${FSGT_BASE}/archive.php?s=${season}`;
export const fsgtArchiveGroupUrl = (groupId: number) => `${FSGT_BASE}/archive_cal.php?g=${groupId}`;

/**
 * The id a coach's pasted link carries: `?e=14933` from his team's calendar, `?g=7870` from his league
 * group. Accepts the old `footidf.fr` address and a bare number, refuses anything else.
 */
export function fsgtIdFromLink(link: string, key: "e" | "g"): number | null {
  const trimmed = link.trim();
  if (/^\d{1,7}$/.test(trimmed)) return Number(trimmed);
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (!/(^|\.)(footfsgtidf\.org|footidf\.fr)$/i.test(url.hostname)) return null;
  const value = url.searchParams.get(key);
  return value && /^\d{1,7}$/.test(value) ? Number(value) : null;
}

/** The cups' indexes: a link to each knockout stage's page, as it is drawn. */
export const FSGT_REGIONAL_CUP_URL = `${FSGT_BASE}/affi_creg.php?s=1`;
export const FSGT_DEPARTMENTAL_CUP_URL = `${FSGT_BASE}/affi_cdep.php?s=1`;
