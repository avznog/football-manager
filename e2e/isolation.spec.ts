/**
 * The team is the tenant (decisions 234–235): two teams on one instance, and nothing of one is
 * reachable from the other.
 *
 * Two fixtures, so two `e2e-…` teams with a coach and eight players each, pruned by the next run like
 * every fixture (decision 044). Team A's coach creates a match through the UI; then:
 *
 *  - team B's coach opens every screen of that match by URL and gets the 404 page each time;
 *  - team B's coach posts an event for it to the game-mode endpoint and is refused (403);
 *  - team A's coach posts an event naming one of **B's** players for his own match and is refused
 *    (400) — the payload is `jsonb`, and this is the check that keeps a goal from being credited
 *    across teams — while the same event naming his own player is accepted, so the refusal is about
 *    the team and not about the request.
 */

import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { playerOf, provisionFixture } from "./fixtures/provision";
import { fillDate, login, logout } from "./helpers/app";

const OPPONENT = "FC Étanche";

function tomorrowParis(): string {
  const date = new Date(Date.now() + 24 * 3600 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(date);
}

function foulOn(matchId: string, memberId: string) {
  return {
    matchId,
    events: [
      {
        clientEventId: randomUUID(),
        type: "FOUL",
        period: 1,
        minute: 0,
        clockMs: 0,
        occurredAt: new Date().toISOString(),
        payload: { memberId },
      },
    ],
  };
}

test("une équipe ne voit ni n’écrit rien d’une autre", async ({ page }) => {
  const a = provisionFixture();
  const b = provisionFixture({ keepOthers: true });
  let matchUrl = "";
  let matchId = "";

  await test.step("team A's coach creates a match", async () => {
    await login(page, a.coach.username, a.password);
    await page.getByRole("link", { name: "Nouveau match" }).first().click();
    await page.getByLabel("Adversaire").fill(OPPONENT);
    await fillDate(page, "Coup d’envoi", `${tomorrowParis()}T15:00`);
    await page.getByRole("button", { name: "Créer le match" }).click();
    await expect(page.getByRole("heading", { level: 1, name: OPPONENT })).toBeVisible();
    matchUrl = new URL(page.url()).pathname;
    matchId = matchUrl.split("/").pop()!;
    expect(matchId).toMatch(/^[0-9a-f-]{36}$/);
  });

  await test.step("team A's coach cannot name team B's player in his own match", async () => {
    const outsider = await page.request.post("/api/match-events", {
      data: foulOn(matchId, playerOf(b, "st").membershipId),
    });
    expect(outsider.status()).toBe(400);
    expect((await outsider.json()).error).toContain("n’est pas de l’équipe");

    const own = await page.request.post("/api/match-events", {
      data: foulOn(matchId, playerOf(a, "st").membershipId),
    });
    expect(own.status()).toBe(200);
  });

  await test.step("team B's coach gets the 404 page on every screen of A's match", async () => {
    await logout(page);
    await login(page, b.coach.username, b.password);
    for (const suffix of ["", "/composition", "/jeu", "/saisie", "/notation", "/recap", "/modifier", "/supprimer"]) {
      await page.goto(`${matchUrl}${suffix}`);
      await expect(page.getByRole("heading", { name: OPPONENT })).toHaveCount(0);
      await expect(page.getByText(/introuvable|n’existe pas/i).first()).toBeVisible();
    }
  });

  await test.step("team B's coach cannot write to A's match", async () => {
    const response = await page.request.post("/api/match-events", {
      data: foulOn(matchId, playerOf(b, "st").membershipId),
    });
    expect(response.status()).toBe(403);
  });
});
