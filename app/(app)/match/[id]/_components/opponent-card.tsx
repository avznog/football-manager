import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { fsgtDayFr, rankFr } from "@/lib/fsgt/labels";
import type { OpponentCard as OpponentCardData } from "@/lib/fsgt/queries";

/**
 * « L'adversaire », on a match page (decision 245): where he stands in our FSGT group, his last five
 * league results, and the way to his page. Rendered only when the FSGT knows his name.
 */
export function OpponentCard({ card }: { card: OpponentCardData }) {
  return (
    <Card
      title="L’adversaire"
      description={
        card.standing
          ? `${card.name} · ${rankFr(card.standing.rank)} de la poule, ${card.standing.points} pts en ${card.standing.played} matchs`
          : card.name
      }
    >
      <div className="space-y-3">
        {card.form.length > 0 ? (
          <ul aria-label="Ses cinq derniers matchs de championnat" className="space-y-1.5">
            {card.form.map((game) => (
              <li key={`${game.date}-${game.against}`} className="flex items-center gap-2 text-sm">
                <Badge variant={game.outcome === "V" ? "success" : game.outcome === "D" ? "danger" : "neutral"} solid aria-hidden>
                  {game.outcome}
                </Badge>
                <span className="w-20 shrink-0 text-xs text-ink-subtle tabular-nums">{fsgtDayFr(game.date)}</span>
                <span className="shrink-0 font-mono whitespace-nowrap tabular-nums">{game.score}</span>
                <span className="min-w-0 truncate text-ink-muted">contre {game.against}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <Link
          href={`/championnat/equipe/${encodeURIComponent(card.norm)}`}
          className="inline-flex min-h-11 items-center text-sm font-medium text-accent"
        >
          Sa saison et nos matchs contre lui →
        </Link>
      </div>
    </Card>
  );
}
