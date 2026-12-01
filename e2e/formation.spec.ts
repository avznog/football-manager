/**
 * A formation per team (decision 239), through the real screens.
 *
 * Team A's coach plans the starting seven of an upcoming match on the 2-3-1, then switches the team to
 * the 3-2-1 from `/equipe`. The plan must follow, post by post where the new shape has the post: the
 * keeper stays in goal, the first centre-back keeps the one DC post, the second becomes a Latéral, the
 * central midfielder and the striker keep theirs. Team B, on the same instance, is still on the 2-3-1.
 *
 * Two fixtures (`keepOthers`), pruned by the next run like every fixture (decision 044).
 */

import { expect, type Locator, type Page, test } from "@playwright/test";

import { playerOf, provisionFixture } from "./fixtures/provision";
import type { FixturePlayer, FixturePlayerKey } from "./fixtures/types";
import { fillDate, login, logout } from "./helpers/app";

const OPPONENT = "AS Formation";

const STARTERS: readonly (readonly [FixturePlayerKey, string])[] = [
  ["gk", "gardien de but"],
  ["lb", "défenseur central"],
  ["cb", "défenseur central"],
  ["rb", "ailier"],
  ["cm1", "ailier"],
  ["cm2", "milieu central"],
  ["st", "attaquant"],
];

function tomorrowParis(): string {
  const date = new Date(Date.now() + 24 * 3600 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(date);
}

/** Same gesture as `happy-path.spec.ts`: tap the bench disc, then the first free post of that name. */
async function place(page: Page, player: FixturePlayer, positionFr: string): Promise<void> {
  await page
    .getByRole("button", { name: `${player.displayName}, numéro ${player.jerseyNumber}`, exact: false })
    .first()
    .click();
  const slot = page.getByRole("button", { name: `Poste libre : ${positionFr}` }).first();
  await slot.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await slot.click();
  await expect(page.getByRole("button", { name: `${player.displayName}, ${positionFr}` })).toBeVisible();
}

function formationCard(page: Page): Locator {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Formation", exact: true }) })
    .last();
}

test("le coach passe l’équipe en 3-2-1 : la compo prévue suit, une autre équipe ne bouge pas", async ({
  page,
}) => {
  const a = provisionFixture();
  const b = provisionFixture({ keepOthers: true });
  let matchUrl = "";

  await test.step("team A's coach plans a starting seven on the 2-3-1", async () => {
    await login(page, a.coach.username, a.password);
    await page.getByRole("link", { name: "Nouveau match" }).first().click();
    await page.getByLabel("Adversaire").fill(OPPONENT);
    await fillDate(page, "Coup d’envoi", `${tomorrowParis()}T15:00`);
    await page.getByRole("button", { name: "Créer le match" }).click();
    await expect(page.getByRole("heading", { level: 1, name: OPPONENT })).toBeVisible();
    matchUrl = new URL(page.url()).pathname;

    await page.getByRole("link", { name: "Composition de départ" }).click();
    for (const [key, slot] of STARTERS) await place(page, playerOf(a, key), slot);
    await page.getByRole("button", { name: "Créer la composition" }).click();
    await expect(page.getByRole("link", { name: "Modifier" }).first()).toBeVisible();
  });

  await test.step("he switches the team to 3-2-1, told that one upcoming match follows", async () => {
    await page.goto("/equipe");
    const card = formationCard(page);
    await expect(card.getByText("actuelle")).toBeVisible();
    await card.getByText("3-2-1", { exact: true }).click();
    await expect(card).toContainText("Les compositions de 1 match à venir passent en 3-2-1");
    await expect(card).toContainText("Les matchs joués ne changent pas.");
    await card.getByRole("button", { name: "Passer en 3-2-1" }).click();
    await expect(card.getByRole("status")).toContainText("L’équipe joue maintenant en 3-2-1.");
  });

  await test.step("the planned seven stands on the 3-2-1, each at his post where it exists", async () => {
    await page.goto(`${matchUrl}/composition`);
    await page.getByRole("link", { name: "Modifier" }).first().click();
    const at = (key: FixturePlayerKey, post: string) =>
      expect(page.getByRole("button", { name: `${playerOf(a, key).displayName}, ${post}` })).toBeVisible();
    await at("gk", "gardien de but");
    await at("lb", "défenseur central");
    await at("cb", "latéral");
    await at("cm2", "milieu central");
    await at("st", "attaquant");
    // Nobody is left on the bench: the seven are all on the pitch, and no « ailier » post exists.
    await expect(page.getByRole("button", { name: /Poste libre/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /, ailier$/ })).toHaveCount(0);
  });

  await test.step("team B, on the same instance, is still on the 2-3-1", async () => {
    await logout(page);
    await login(page, b.coach.username, b.password);
    await page.goto("/equipe");
    const card = formationCard(page);
    const current = card.locator("label").filter({ hasText: "actuelle" });
    await expect(current).toContainText("2-3-1");
  });
});
