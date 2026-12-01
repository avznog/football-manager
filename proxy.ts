/**
 * Optimistic routing guard (Next 16: what used to be `middleware.ts`).
 *
 * This file only ever *reads a cookie*. It never queries the database and never decides
 * anything that matters — it runs on prefetches and on every navigation, and a forged cookie
 * would sail straight through it. The real guard is `requireTeamContext()` in the
 * `(app)` layout, backed by `can()` on every mutation (`docs/NEXTJS16.md` §6).
 *
 * Its only job is to save a round trip: send a visitor with no session token to the login
 * screen, and a visitor who has one away from it.
 */

import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE } from "@/lib/auth/cookies";

/**
 * Reachable without a session.
 *
 * `/api/dev/trace` is here because the guard below 307-redirects any extension-less path with no
 * session cookie to `/connexion`: the trace sink would then answer HTML to a `fetch` and swallow
 * precisely the captures worth having, the ones taken on `/connexion` and `/rejoindre` where there
 * is no session by definition. The same applies to the `GET` that serves the capture script: a
 * redirect there would make the bookmark's `<script src>` load HTML. Being public here is not being
 * open — the sink itself only exists off production and demands a shared secret on both verbs
 * (`lib/dev/trace.ts`, `isTraceRequestAllowed`).
 *
 * `/deconnexion` is here for the opposite reason to the others: it is reached **with** a cookie, and
 * its whole job is to delete it (decision 143). Without it in this list the second rule below would
 * not catch it — that one only fires on `/connexion` — but the first would, on the day a visitor
 * with no cookie at all hits it, sending a logout to `/connexion?suivant=/deconnexion` and leaving a
 * loop one trivial change away. Listing it says the route needs no session, which is true: it
 * removes one.
 */
const PUBLIC_PATHS = ["/connexion", "/rejoindre", "/deconnexion", "/api/dev/trace", "/api/health"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSessionCookie = request.cookies.has(SESSION_COOKIE);
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!hasSessionCookie && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = "";
    // Remember where they were going, so login can land them there.
    if (pathname !== "/") url.searchParams.set("suivant", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }

  // `/rejoindre` stays open to a signed-in player: that is how you join a second team, and
  // how a user with no team gets one at all.
  if (hasSessionCookie && pathname === "/connexion") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  /**
   * Everything except Next's own build output and any path that names a file.
   *
   * This used to enumerate the static files — `favicon.ico`, `icon.svg`, `manifest.webmanifest`
   * and friends — and the enumeration was a claim about the whole of `public/` that nobody
   * maintained: the three PWA icons `app/manifest.ts` points at were never in it, so every
   * `GET /icon-192.png` answered `307 /connexion?suivant=%2Ficon-192.png`, the browser followed
   * it, got HTML, and reported an invalid image. The install prompt had no icon from the first
   * day, in production too. Nothing caught it because a missing manifest icon breaks nothing a
   * test asserts on — the list failed silently, which is what lists that must be maintained do.
   *
   * So the exclusion is the *class* instead: a trailing file extension. Every route in this app
   * is a French word with no dot in it (`/calendrier`, `/match/1/jeu`), so excluding anything
   * ending in `.<ext>` loses nothing routable, and a fourth file dropped into `public/` is
   * served without this file having to be edited. `proxy.test.ts` asserts that by reading the
   * directory rather than naming its contents.
   *
   * `_vercel` is the second exclusion, and it is there for the `/api/dev/trace` reason one level
   * up: Web Analytics beacons `POST /_vercel/insights/view` and Speed Insights beacons
   * `POST /_vercel/speed-insights/vitals`, both **extension-less**, so the guard below would
   * 307 them to `/connexion` and answer HTML to a `fetch` — on `/connexion` and `/rejoindre`
   * above all, the two pages a visitor sees before there is any session to find, and the only
   * pages where a first-visit measurement can be taken at all. The scripts themselves end in
   * `.js` and were already excluded by the rule above. Nothing under `/_vercel/` is an
   * application route, so this is not a permission decision made in the matcher: there is simply
   * nothing here for the guard to decide.
   */
  matcher: ["/((?!_next/static|_next/image|_vercel|.*\\.[a-zA-Z0-9]+$).*)"],
};
