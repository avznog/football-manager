/**
 * « This wish is for a post of the team's formation » (decision 239), as a SQL condition over
 * `player_positions` joined to `team_members`.
 *
 * A player's wishes are stored for every post he ever named; a team that changes shape keeps them, and
 * the screens show — and the équipe type uses — only those its current formation has. A wish for
 * « Ailier » in a team on 3-2-1 is kept, invisible, and back the day the team returns to a shape with
 * wingers. One condition, used by every query that reads wishes, so the screens cannot disagree.
 */

import { sql } from "drizzle-orm";

/*
 * Identifiers spelled out rather than interpolated: inside a subquery Drizzle may render a column
 * unqualified (`"id"`), which here would bind to the wrong table (found in `/admin`, decision 235).
 * The outer query must have `player_positions` and `team_members` in scope under those names.
 */
export const wishIsInTeamShape = sql`exists (
  select 1 from "formation_slots" "wish_fs"
  join "teams" "wish_t" on "wish_t"."formation_id" = "wish_fs"."formation_id"
  where "wish_t"."id" = "team_members"."team_id"
    and "wish_fs"."position_code" = "player_positions"."position_code"
)`;
