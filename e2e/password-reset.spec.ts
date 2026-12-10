/**
 * A coach gives a teammate a new password from his profile (decision 247): the old one stops
 * working, the new one opens the app, and the coach's own profile offers no such card.
 *
 * Cheap on purpose, like `positions.spec.ts`: the fixture's own team (decision 044), one form.
 */

import { expect, test } from "@playwright/test";

import { playerOf, provisionFixture } from "./fixtures/provision";
import { login, logout } from "./helpers/app";

const NEW_PASSWORD = "nouveau-depart-7";

test("le coach réinitialise le mot de passe d’un joueur", async ({ page }) => {
  const fixture = provisionFixture();
  const player = playerOf(fixture, "sub");

  await login(page, fixture.coach.username, fixture.password);

  // Never on himself: his own page has no card.
  await page.goto(`/joueur/${fixture.coach.membershipId}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(fixture.coach.displayName);
  await expect(page.getByRole("button", { name: "Réinitialiser le mot de passe" })).toHaveCount(0);

  await page.goto(`/joueur/${player.membershipId}`);
  await page.getByRole("button", { name: "Réinitialiser le mot de passe" }).click();

  // A typo in the second field is refused before anything is written.
  await page.getByLabel("Nouveau mot de passe").fill(NEW_PASSWORD);
  await page.getByLabel("Confirme le mot de passe").fill(`${NEW_PASSWORD}x`);
  await page.getByRole("button", { name: "Changer le mot de passe" }).click();
  await expect(page.getByText("Les deux saisies ne correspondent pas.")).toBeVisible();

  await page.getByLabel("Nouveau mot de passe").fill(NEW_PASSWORD);
  await page.getByLabel("Confirme le mot de passe").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Changer le mot de passe" }).click();
  await expect(page.getByText(`Mot de passe de ${player.displayName} changé`)).toBeVisible();

  await logout(page);

  // The old password is refused…
  await page.getByLabel("Nom d’utilisateur").fill(player.username);
  await page.getByLabel("Mot de passe").fill(fixture.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByText("Identifiant ou mot de passe incorrect.")).toBeVisible();

  // …and the new one opens the app.
  await login(page, player.username, NEW_PASSWORD);
});
