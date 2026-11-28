import { Button } from "@/components/ui/button";
import { formatAverage, getResultsSummaryLabel } from "@/lib/result";
import { computeStats } from "@/lib/stats";

export interface ResultsBarProps {
  votes: Record<string, string>;
  /** Cards for this room, used to order the distribution and parse results. */
  deck: readonly string[];
  isHost: boolean;
  pending: string | null;
  onNewRound: () => void;
}

/**
 * Bottom results region: one bar per voted value, the average/consensus
 * summary, and the round action. It replaces the deck after reveal.
 */
export function ResultsBar({
  votes,
  deck,
  isHost,
  pending,
  onNewRound,
}: ResultsBarProps) {
  const stats = computeStats(votes, deck);
  const summary = getResultsSummaryLabel(stats);
  const primary =
    stats.average === null ? summary : `Average ${formatAverage(stats.average)}`;
  const secondary = stats.average === null ? null : summary;
  const maxCount = Math.max(
    ...stats.distribution.map(({ count }) => count),
    1,
  );

  return (
    <section
      aria-label="Results"
      className="shrink-0 border-t border-border bg-background pb-[calc(env(safe-area-inset-bottom)_+_0.75rem)]"
    >
      <div className="mx-auto w-full max-w-[1100px] px-4 sm:px-6">
        <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:gap-6">
          <ul
            aria-label="Distribution"
            className="flex min-w-0 flex-1 snap-x items-end gap-3 overflow-x-auto pb-1 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {stats.distribution.map(({ value, count }) => (
              <li
                key={value}
                aria-label={`${value}: ${count} ${
                  count === 1 ? "vote" : "votes"
                }`}
                className="flex shrink-0 snap-start flex-col items-center gap-0.5"
              >
                <span
                  aria-hidden="true"
                  className="text-[10px] font-semibold tabular-nums text-muted-foreground"
                >
                  {count}
                </span>
                <div
                  aria-hidden="true"
                  className="flex h-8 w-9 items-end overflow-hidden rounded-[4px] bg-secondary"
                >
                  <div
                    className="w-full rounded-t-[4px] bg-primary"
                    style={{
                      height: `${Math.max(12, (count / maxCount) * 100)}%`,
                    }}
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="font-mono text-[11px] font-semibold leading-3"
                >
                  {value}
                </span>
              </li>
            ))}
          </ul>

          <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
            <div className="flex flex-col">
              <p className="text-sm font-semibold tabular-nums">{primary}</p>
              {secondary ? (
                <p className="text-xs text-muted-foreground">{secondary}</p>
              ) : null}
            </div>

            {isHost ? (
              <Button
                type="button"
                onClick={onNewRound}
                disabled={pending !== null}
              >
                {pending === "newRound" ? "Starting…" : "New round"}
              </Button>
            ) : (
              <p className="max-w-[15rem] text-xs text-muted-foreground">
                Waiting for the host to start a new round.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
