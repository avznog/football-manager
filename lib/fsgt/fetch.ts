import "server-only";

/**
 * Downloading one FSGT page, politely (decision 245). The site is an association's, on a small host,
 * and updated weekly; nothing here should ever look like a crawler hammering it from a team's app.
 *
 * - **one request a second**, at most, from this process;
 * - **ten seconds**, then give up: a page must never hang on the FSGT;
 * - a User-Agent that names the application and no person;
 * - the site is ISO-8859-1 and says so: decoded as windows-1252 (its superset, which also maps the
 *   0x80–0x9F punctuation old pages use), once, here.
 *
 * It returns the text or a reason, never throws: the caller decides whether a failure matters.
 */

const USER_AGENT = "football-manager/1.0 (club team tool; reads public FSGT results)";
const MIN_GAP_MS = 1000;
const TIMEOUT_MS = 10_000;

let lastRequestAt = 0;

export type FsgtFetchResult = { ok: true; html: string } | { ok: false; reason: string };

export async function fetchFsgtPage(url: string): Promise<FsgtFetchResult> {
  // The end-to-end suite sets this: a browser test must never reach an association's server, and the
  // pages it needs are in the cache its fixture fills (`e2e/fixtures/seed.ts --fsgt`).
  if (process.env.FSGT_OFFLINE === "1") return { ok: false, reason: "FSGT_OFFLINE" };
  const wait = lastRequestAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();

  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return { ok: false, reason: `HTTP ${response.status}` };
    const bytes = await response.arrayBuffer();
    return { ok: true, html: new TextDecoder("windows-1252").decode(bytes) };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
