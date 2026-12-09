/**
 * « Championnat » (decision 245), on the FSGT pages saved on 2026-12-09: the fixture links its team to
 * them and puts their parsed copies in the cache, fresh, so this never reaches footfsgtidf.org.
 *
 * Every member sees the page; only a coach links or unlinks the team, and a pasted link from anywhere
 * but the FSGT is refused.
 */

import { expect, test } from "@playwright/test";

import { provisionFixture } from "./fixtures/provision";
import { login, logout } from "./helpers/app";

test("le classement FSGT, nos coupes, pour tous ; le lien, pour le coach", async ({ page }) => {
  const fixture = provisionFixture({ fsgt: true });

  await test.step("the coach reads the FSGT's own table, our row marked, and our cups", async () => {
    await login(page, fixture.coach.username, fixture.password);
    await page.goto("/championnat");
    await expect(page.getByRole("heading", { level: 1, name: "FSGT" })).toBeVisible();
    const rows = page.locator("tbody tr");
    await expect(rows).toHaveCount(10);
    await expect(rows.first()).toContainText("MINCHESTER PARIS");
    await expect(rows.first()).toContainText("21");
    await expect(page.locator('tbody tr[aria-current="true"]')).toContainText("LES 7 ORTEILS DE LA MAIN");
    // The chips: the league, then our cups as our own FSGT page lists them.
    await expect(page.getByRole("link", { name: "Championnat", exact: true })).toHaveAttribute("aria-current", "true");
    await page.getByRole("link", { name: "Challenge d’automne", exact: true }).click();
    await expect(page.getByText(/159e/)).toBeVisible();
    await expect(page.getByText(/Coupe IDF Bronze/).first()).toBeVisible();
  });

  await test.step("a player reads the same page", async () => {
    await logout(page);
    await login(page, fixture.players[0]!.username, fixture.password);
    await page.goto("/championnat");
    await expect(page.locator("tbody tr")).toHaveCount(10);
  });

  await test.step("the coach unlinks the team, then links it again; a foreign link is refused", async () => {
    await logout(page);
    await login(page, fixture.coach.username, fixture.password);
    await page.goto("/equipe");
    const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Championnat FSGT" }) }).last();

    await card.getByLabel("Le calendrier de ton équipe").fill("");
    await card.getByLabel("Ta poule de championnat").fill("");
    await card.getByRole("button", { name: "Enregistrer les liens" }).click();
    await page.goto("/championnat");
    await expect(page.getByText("Pas de championnat FSGT relié")).toBeVisible();

    await page.goto("/equipe");
    await card.getByLabel("Le calendrier de ton équipe").fill("https://exemple.fr/calendriers.php?e=14933");
    await card.getByLabel("Ta poule de championnat").fill("https://www.footfsgtidf.org/calendriers.php?g=7870");
    await card.getByRole("button", { name: "Enregistrer les liens" }).click();
    await expect(card.getByText(/Colle le lien du calendrier de ton équipe/)).toBeVisible();

    await card.getByLabel("Le calendrier de ton équipe").fill("https://www.footfsgtidf.org/calendriers.php?e=14933");
    await card.getByRole("button", { name: "Enregistrer les liens" }).click();
    await page.goto("/championnat");
    await expect(page.locator("tbody tr")).toHaveCount(10);
  });
});
