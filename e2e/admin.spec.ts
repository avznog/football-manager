/**
 * The super admin's area, `/admin` (decision 235), walked end to end: a team created without him, its
 * coach arriving with the code it printed, the coach's password reset, the team archived and brought
 * back, opened by the super admin under the administrator banner, and deleted.
 *
 * Two browsers, because the point of most steps is what the *other* person then sees: the coach losing
 * his team to an archive is only visible from the coach's side.
 *
 * Its team is named `e2e-…` on purpose — typed as the slug — so the next run prunes it if this one
 * dies before the deletion step (decision 044). The new coach's account is `e2e-…` for the same reason.
 */

import { expect, type Page, test } from "@playwright/test";

import { provisionFixture } from "./fixtures/provision";
import { login } from "./helpers/app";

/** Like `login`, for an account whose landing is not the calendar. */
async function loginTo(page: Page, username: string, password: string, landing: RegExp) {
  await page.goto("/connexion");
  await page.getByLabel("Nom d’utilisateur").fill(username);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(landing);
}

test("le super admin crée une équipe, son coach la rejoint, elle est archivée, ouverte puis supprimée", async ({
  page,
  browser,
}) => {
  const fixture = provisionFixture();
  const teamName = `E2E ${fixture.runId} club`;
  const slug = `e2e-${fixture.runId}-club`;
  const coachUsername = `e2e-${fixture.runId}-nc`;
  const coachName = "Noémie Carrel";
  const newPassword = "nouveau-mdp-e2e";

  const coachContext = await browser.newContext();
  const coach = await coachContext.newPage();
  const teamRow = () => page.getByRole("listitem", { name: teamName });

  await test.step("a coach of another team gets a 404 on /admin", async () => {
    await login(coach, fixture.coach.username, fixture.password);
    await coach.goto("/admin");
    await expect(coach.getByRole("heading", { name: "Équipes" })).toHaveCount(0);
    await coach.context().clearCookies();
  });

  let code = "";

  await test.step("a super admin in no team lands on /admin and creates a team, getting a coach code", async () => {
    await loginTo(page, fixture.admin.username, fixture.password, /\/admin$/);
    await expect(page.getByRole("heading", { level: 1, name: "Équipes" })).toBeVisible();

    await page.getByLabel("Nom de l’équipe").fill(teamName);
    await page.getByLabel(/Identifiant/).fill(slug);
    await page.getByRole("button", { name: "Créer l’équipe" }).click();

    const status = page.getByRole("status").filter({ hasText: teamName });
    await expect(status).toContainText("est créée");
    const shown = (await status.textContent()) ?? "";
    code = shown.match(/[A-Z0-9]{4}-[A-Z0-9]{4}/)?.[0]?.replace("-", "") ?? "";
    expect(code).toHaveLength(8);

    // In the list, with nobody in it: the super admin was not made a member.
    await expect(teamRow()).toContainText("0 membre · 0 match");
  });

  await test.step("a stranger joins with the code and is the team's coach", async () => {
    await coach.goto(`/rejoindre?code=${code}`);
    await coach.getByLabel("Ton prénom").fill(coachName);
    await coach.getByLabel("Nom d’utilisateur").fill(coachUsername);
    await coach.getByLabel("Mot de passe").fill(fixture.password);
    await coach.getByRole("button", { name: "Créer mon compte" }).click();
    await expect(coach.getByRole("heading", { level: 1, name: "Calendrier" })).toBeVisible();

    await coach.goto("/moi");
    const myTeam = coach
      .locator("section")
      .filter({ has: coach.getByRole("heading", { name: "Mon équipe" }) });
    await expect(myTeam).toContainText(teamName);
    await expect(myTeam.getByText("coach", { exact: true })).toBeVisible();
  });

  await test.step("the team list counts him, and the fixture team's squad", async () => {
    await page.goto("/admin");
    await expect(teamRow()).toContainText("1 membre · 0 match");
    // Nine: the fixture's coach and its eight players. A list that counted nothing read « 0 membre »
    // for every team, this one included, and the step above could not tell.
    await expect(page.getByRole("listitem", { name: fixture.team.name, exact: true })).toContainText("9 membres");
  });

  await test.step("the accounts page finds him, with his team and role, and resets his password", async () => {
    await page.goto("/admin/comptes");
    await page.getByRole("searchbox", { name: "Chercher un compte" }).fill(coachUsername);
    await page.getByRole("button", { name: "Chercher" }).click();
    await expect(page).toHaveURL(/\/admin\/comptes\?q=/);

    const row = page.getByRole("listitem", { name: coachName });
    await expect(row).toContainText(`@${coachUsername}`);
    await expect(row).toContainText(`${teamName} · Coach`);

    await row.getByText("Réinitialiser le mot de passe").click();
    await row.getByLabel(`Nouveau mot de passe de ${coachName}`).fill(newPassword);
    await row.getByRole("button", { name: "Changer le mot de passe" }).click();
    await expect(row.getByRole("status")).toHaveText("Mot de passe changé. Donne-le-lui.");

    // His session went with the old password; the new one works.
    await coach.goto("/calendrier");
    await expect(coach.getByRole("button", { name: "Se connecter" })).toBeVisible();
    await login(coach, coachUsername, newPassword);
  });

  await test.step("archived, the team is gone for its coach, who is told why", async () => {
    await page.goto("/admin");
    await teamRow().getByRole("button", { name: "Archiver" }).click();
    await expect(teamRow()).toContainText("Archivée le");

    await coach.goto("/calendrier");
    await expect(coach).toHaveURL(/\/rejoindre$/);
    await expect(coach.getByText("Ton équipe a été archivée.")).toBeVisible();
  });

  await test.step("brought back, it is his again", async () => {
    await teamRow().getByRole("button", { name: "Désarchiver" }).click();
    await expect(teamRow()).not.toContainText("Archivée le");

    await coach.goto("/");
    await expect(coach.getByRole("heading", { level: 1, name: "Calendrier" })).toBeVisible();
  });

  await test.step("opened by the super admin, under the administrator banner", async () => {
    await teamRow().getByRole("button", { name: "Ouvrir" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Calendrier" })).toBeVisible();
    await expect(
      page.getByText("Mode administrateur — tu n’es pas membre de cette équipe"),
    ).toBeVisible();

    await page.goto("/equipe");
    await expect(page.getByRole("heading", { level: 1, name: teamName })).toBeVisible();
    await expect(page.getByText(coachName)).toBeVisible();

    await page.getByRole("link", { name: "Revenir à l’administration" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Équipes" })).toBeVisible();
  });

  await test.step("deleted behind a confirmation that counts what goes, the accounts staying", async () => {
    await teamRow().getByRole("link", { name: "Supprimer" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Supprimer l’équipe" })).toBeVisible();
    await expect(page.getByText("1 membre la perd ; son compte reste.")).toBeVisible();

    await page.getByRole("button", { name: "Supprimer définitivement" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(teamRow()).toHaveCount(0);

    // The account is still there, in no team.
    await page.goto(`/admin/comptes?q=${coachUsername}`);
    await expect(page.getByRole("listitem", { name: coachName })).toContainText(
      "Dans aucune équipe.",
    );

    // And its owner is back on the join screen, with no archive to speak of.
    await coach.goto("/");
    await expect(coach).toHaveURL(/\/rejoindre$/);
    await expect(coach.getByText("Ton équipe a été archivée.")).toHaveCount(0);
  });

  await coachContext.close();
});
