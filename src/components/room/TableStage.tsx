import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Seat } from "@/components/room/Seat";
import { Button } from "@/components/ui/button";
import type { ParticipantView } from "@/lib/backend/types";
import { getBigResult, getResultAnnouncement } from "@/lib/result";
import { computeSeatLayout } from "@/lib/seatLayout";
import { computeStats } from "@/lib/stats";
import { getPersonalVoteStatus, getVoteStatus } from "@/lib/voteStatus";

/** Mirrors the seat box reserved by computeSeatLayout. */
const NAME_HEIGHT = 32;
const SEAT_BOX_HEIGHT = 80 + NAME_HEIGHT;
/** The seat column is 64px wide; the layout reserves a 48px card slot. */
const SEAT_BOX_WIDTH = 64;

/** Mirrors the stage width cap and page gutters used by RoomPage. */
const STAGE_MAX_WIDTH = 960;
const MOBILE_GUTTER = 32;
const DESKTOP_GUTTER = 48;

/**
 * First-render estimate so the ring is already scaled to the viewport before
 * any observer fires. ResizeObserver is unavailable in some embedded browsers,
 * and measuring only in an effect would let a wide ring overflow on load.
 */
function estimateStageWidth(): number | null {
  if (typeof window === "undefined") return null;
  const gutter = window.innerWidth >= 640 ? DESKTOP_GUTTER : MOBILE_GUTTER;
  return Math.min(STAGE_MAX_WIDTH, Math.max(0, window.innerWidth - gutter));
}

export interface TableStageProps {
  participants: ParticipantView[];
  meId: string;
  revealed: boolean;
  votes: Record<string, string> | null;
  /** Cards for this room, used to order the distribution and parse results. */
  deck: readonly string[];
  myVote: string | null;
  voteCount: number;
  participantCount: number;
  isHost: boolean;
  pending: string | null;
  onReveal: () => void;
}

/** Host first, then join order, then name; stable when a vote arrives. */
function sortSeats(participants: ParticipantView[]): ParticipantView[] {
  return [...participants].sort((a, b) => {
    if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;

    const joined = a.joinedAt.localeCompare(b.joinedAt);
    if (joined !== 0) return joined;

    return a.name.localeCompare(b.name);
  });
}

/**
 * Expanding table with a perimeter seat ring. The ring is scaled down only
 * when its nominal size exceeds the stage; the ring itself never scrolls.
 * Vote counts live on the seats, so the table only carries the next action.
 */
export function TableStage({
  participants,
  meId,
  revealed,
  votes,
  deck,
  myVote,
  voteCount,
  participantCount,
  isHost,
  pending,
  onReveal,
}: TableStageProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState<number | null>(
    estimateStageWidth,
  );

  const measure = () => {
    const width = sectionRef.current?.getBoundingClientRect().width ?? 0;
    if (width > 0) {
      setAvailableWidth((current) => (current === width ? current : width));
    }
  };

  // Measure synchronously before the first paint: observers and animation
  // frames can be suspended in background tabs, but layout is available.
  useLayoutEffect(() => {
    measure();
  }, []);

  // Keep the ring fitted when the stage or viewport changes size.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return;

    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => measure());
    observer?.observe(node);

    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const layout = computeSeatLayout(participants.length, {
    nameHeight: NAME_HEIGHT,
  });
  const sorted = sortSeats(participants);

  const halfWidth = Math.max(
    layout.tableWidth / 2,
    ...layout.seats.map((seat) => Math.abs(seat.x) + SEAT_BOX_WIDTH / 2),
  );
  const halfHeight = Math.max(
    layout.tableHeight / 2,
    ...layout.seats.map((seat) => Math.abs(seat.y) + SEAT_BOX_HEIGHT / 2),
  );
  const ringWidth = halfWidth * 2;
  const ringHeight = halfHeight * 2;
  const fitScale =
    availableWidth && availableWidth > 0
      ? Math.min(1, availableWidth / ringWidth)
      : 1;
  const scale = Math.min(layout.scale, fitScale);

  const status = getVoteStatus({
    voteCount,
    participantCount,
    revealed,
    isHost,
  });
  const stats = revealed ? computeStats(votes ?? {}, deck) : null;
  const result = stats ? getBigResult(stats) : null;

  // One polite live region owns both announcements. The result is described
  // here instead of repeating it in the table result and the results bar.
  const announcement = stats
    ? getResultAnnouncement(stats)
    : `${status} ${getPersonalVoteStatus(myVote)}`;

  return (
    <section
      ref={sectionRef}
      aria-label="Table"
      className="mx-auto flex w-full max-w-[960px] flex-col items-center gap-3"
    >
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      <div
        className="relative"
        style={{ width: ringWidth * scale, height: ringHeight * scale }}
      >
        <div
          className="absolute left-1/2 top-1/2"
          style={{
            width: ringWidth,
            height: ringHeight,
            transform: `translate(-50%, -50%) scale(${scale})`,
            transformOrigin: "center",
          }}
        >
          <div
            data-slot="table"
            className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[2rem] border border-border bg-card/80 px-6 text-center shadow-xl shadow-background/50"
            style={{ width: layout.tableWidth, height: layout.tableHeight }}
          >
            {result ? (
              <div className="flex flex-col items-center gap-0.5">
                <p className="font-display text-4xl font-bold leading-none tabular-nums sm:text-5xl">
                  {result.value}
                </p>
                <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                  {result.label}
                </p>
              </div>
            ) : voteCount === 0 ? (
              <div className="flex flex-col items-center gap-1">
                <p className="font-display text-lg font-semibold sm:text-xl">
                  Pick your card!
                </p>
                {participantCount === 1 ? (
                  <p className="text-xs text-muted-foreground">
                    You&apos;re the only one here. Share the invite link.
                  </p>
                ) : null}
              </div>
            ) : isHost ? (
              <Button
                type="button"
                onClick={onReveal}
                disabled={pending !== null}
              >
                {pending === "reveal" ? "Revealing…" : "Reveal votes"}
              </Button>
            ) : (
              <p className="font-display text-lg font-semibold sm:text-xl">
                Waiting for the host…
              </p>
            )}
          </div>

          {/*
            The seat ring spans the whole stage, so it must not swallow clicks
            meant for the table and its actions. Only the seats themselves are
            interactive (name tooltips).
          */}
          <div
            role="list"
            aria-label="Seats"
            className="pointer-events-none absolute inset-0"
          >
            {sorted.map((participant, index) => {
              const slot = layout.seats[index];
              if (!slot) return null;

              return (
                <div
                  key={participant.id}
                  role="listitem"
                  data-seat-edge={slot.edge}
                  data-seat-index={slot.index}
                  className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: `calc(50% + ${slot.x}px)`,
                    top: `calc(50% + ${slot.y}px)`,
                  }}
                >
                  <Seat
                    participant={participant}
                    isMe={participant.id === meId}
                    revealed={revealed}
                    vote={revealed ? (votes?.[participant.id] ?? null) : null}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
