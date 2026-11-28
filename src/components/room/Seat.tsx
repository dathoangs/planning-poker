import { Check } from "lucide-react";
import type { ParticipantView } from "@/lib/backend/types";
import { cn } from "@/lib/utils";

export interface SeatProps {
  participant: ParticipantView;
  isMe: boolean;
  revealed: boolean;
  /** The revealed value; null before reveal or for a participant who did not vote. */
  vote: string | null;
}

/**
 * One perimeter seat: card, name, host/you badges, presence, and voted state.
 * Before a vote the seat is an empty accent frame; a voted seat shows a filled
 * card back, and the reveal flips voters to their value.
 */
export function Seat({ participant, isMe, revealed, vote }: SeatProps) {
  const showValue = revealed && vote !== null;
  const waiting = !revealed && !participant.hasVoted;
  const votedHidden = !revealed && participant.hasVoted;
  const cardState = waiting
    ? "waiting"
    : votedHidden
      ? "voted"
      : showValue
        ? "value"
        : "empty";

  return (
    <div className="flex w-16 flex-col items-center">
      <div
        data-slot="seat-card"
        data-state={cardState}
        className={cn(
          "relative flex h-20 w-12 items-center justify-center rounded-lg border-2 text-xl font-semibold transition-colors motion-reduce:transition-none",
          waiting && "border-primary/45 bg-transparent",
          votedHidden &&
            "border-primary/80 bg-secondary text-primary shadow-sm shadow-primary/10",
          showValue &&
            "border-primary bg-primary text-primary-foreground shadow-lg shadow-primary/20",
          revealed &&
            !showValue &&
            "border-dashed border-border bg-secondary/40 text-muted-foreground",
        )}
      >
        {waiting ? null : votedHidden ? (
          <span aria-hidden="true">♠</span>
        ) : showValue ? (
          <span>{vote}</span>
        ) : (
          <span className="px-0.5 text-center text-[10px] font-medium leading-tight">
            No vote
          </span>
        )}

        {votedHidden ? (
          <span className="absolute -bottom-1 -right-1 grid size-4 place-items-center rounded-full bg-accent text-accent-foreground">
            <Check className="size-2.5" aria-hidden="true" />
            <span className="sr-only">Voted</span>
          </span>
        ) : null}

        {isMe ? (
          <span className="absolute -right-2 -top-2 rounded-sm bg-primary px-1 text-[9px] font-semibold uppercase leading-3 tracking-wide text-primary-foreground">
            You
          </span>
        ) : null}
      </div>

      <div className="mt-1.5 flex h-3 w-full items-center justify-center gap-1">
        <span
          className="min-w-0 truncate text-[11px] font-medium leading-3"
          title={participant.name}
        >
          {participant.name}
        </span>
        {participant.isHost ? (
          <span className="shrink-0 rounded-sm bg-secondary px-1 text-[9px] font-semibold uppercase leading-3 tracking-wide text-secondary-foreground">
            Host
          </span>
        ) : null}
      </div>

      <div className="mt-0.5 flex h-3 w-full items-center justify-center gap-1 text-[10px] leading-3 text-muted-foreground">
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            participant.online ? "bg-accent" : "bg-muted-foreground/50",
          )}
        />
        <span>{participant.online ? "Online" : "Away"}</span>
      </div>
    </div>
  );
}
