import "server-only";

/**
 * FSGT pages for the screens (decision 245): from the `fsgt_pages` cache, refreshed in the background.
 *
 * The FSGT updates its results weekly, so a copy under twelve hours old is served as it is. An older
 * one is **also served at once** — the reader never waits on the FSGT — and refreshed after the
 * response with `after()`. Only a page never fetched before is downloaded while the reader waits. If
 * the FSGT is down, the last good copy stays and the screen keeps saying how old it is: a failure marks
 * the row `ok = false` without touching what it holds.
 *
 * No cron is needed: the first visit after twelve hours is the refresh.
 */

import { eq, sql } from "drizzle-orm";
import { after } from "next/server";

import { db } from "@/db/client";
import { fsgtPages } from "@/db/schema";
import { fetchFsgtPage } from "./fetch";

const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export type FsgtCopy<T> = { data: T; fetchedAt: string };

async function refresh<T>(url: string, parse: (html: string) => T): Promise<FsgtCopy<T> | null> {
  const result = await fetchFsgtPage(url);
  if (!result.ok) {
    await db.update(fsgtPages).set({ ok: false }).where(eq(fsgtPages.url, url));
    console.error("fsgt: fetch failed", { url, reason: result.reason });
    return null;
  }
  const parsed = parse(result.html);
  const fetchedAt = new Date();
  await db
    .insert(fsgtPages)
    .values({ url, fetchedAt, parsed: parsed as object, ok: true })
    .onConflictDoUpdate({
      target: fsgtPages.url,
      set: { fetchedAt, parsed: sql`excluded.parsed`, ok: true },
    });
  return { data: parsed, fetchedAt: fetchedAt.toISOString() };
}

/**
 * One FSGT page, parsed. Null only when it has never been fetched and the FSGT cannot be reached now.
 * `parse` must return plain JSON: it is what is stored.
 */
export async function getFsgtPage<T>(url: string, parse: (html: string) => T): Promise<FsgtCopy<T> | null> {
  const [row] = await db
    .select({ parsed: fsgtPages.parsed, fetchedAt: fsgtPages.fetchedAt })
    .from(fsgtPages)
    .where(eq(fsgtPages.url, url))
    .limit(1);

  if (!row) return refresh(url, parse);

  if (Date.now() - row.fetchedAt.getTime() > MAX_AGE_MS) {
    after(async () => {
      await refresh(url, parse);
    });
  }
  return { data: row.parsed as T, fetchedAt: row.fetchedAt.toISOString() };
}
