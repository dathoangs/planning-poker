import { useEffect, useRef } from "react";
import { VoteCard } from "@/components/room/VoteCard";
import { Button } from "@/components/ui/button";

export interface BottomDeckProps {
  /** Cards for this room, in display order. */
  deck: readonly string[];
  myVote: string | null;
  pending: string | null;
  onVote: (value: string) => void;
  onClear: () => void;
}

/**
 * Bottom voting region: the card row and the clear action. Vote counts and the
 * reveal action live on the table/seats, so this region stays minimal.
 */
export function BottomDeck({
  deck,
  myVote,
  pending,
  onVote,
  onClear,
}: BottomDeckProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const busy = pending !== null;

  // Keep the selected card visible in the mobile scroll row.
  useEffect(() => {
    if (!myVote) return;

    rowRef.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [myVote]);

  return (
    <section
      aria-label="Voting"
      className="shrink-0 border-t border-border bg-background pb-[calc(env(safe-area-inset-bottom)_+_0.75rem)]"
    >
      <div className="mx-auto w-full max-w-[1100px] px-4 sm:px-6">
        <div className="relative mt-2">
          <div
            ref={rowRef}
            className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-center"
          >
            {deck.map((value) => (
              <VoteCard
                key={value}
                value={value}
                selected={myVote === value}
                disabled={busy}
                onSelect={onVote}
              />
            ))}
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-background to-transparent md:hidden"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-5 bg-gradient-to-l from-background to-transparent md:hidden"
          />
        </div>

        {myVote ? (
          <div className="flex h-8 items-center justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClear}
              disabled={busy}
            >
              Clear vote
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
