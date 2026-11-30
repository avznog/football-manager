/**
 * Whose password a coach may set (decision 233).
 *
 * `users.password_hash` is **global**: one account, one password, whichever teams it belongs to. A
 * coach's authority is one team. So a coach may set the password of an account that is nothing but a
 * member of his own team, and of nobody else — not the super admin (who is a member of every team he
 * founded, and whose password opens all of them), not a teammate who also plays in another team (whose
 * other coach did not agree), not somebody who has left. Those are the super admin's to reset.
 *
 * Pure, and no database: the action brings the facts.
 */

export type PasswordResetTarget = {
  /** The target account is the application's super admin. */
  isSuperAdmin: boolean;
  /** The target's membership of this team has ended (`left_at` is set). */
  hasLeft: boolean;
  /** How many **other** teams the target is an active member of. */
  otherActiveTeams: number;
};

/** The refusal in French, or `null` when the reset is the coach's to make. */
export function coachPasswordResetRefusalFr(
  actorIsSuperAdmin: boolean,
  target: PasswordResetTarget,
): string | null {
  if (actorIsSuperAdmin) return null;
  if (target.isSuperAdmin || target.otherActiveTeams > 0) {
    return "Ce compte ne dépend pas que de ton équipe : seul l’administrateur de l’application peut changer son mot de passe.";
  }
  if (target.hasLeft) return "Ce joueur a quitté l’équipe.";
  return null;
}
