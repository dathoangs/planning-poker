import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { BottomDeck } from "@/components/room/BottomDeck";
import { HostAwayBanner } from "@/components/room/HostAwayBanner";
import { JoinGate } from "@/components/room/JoinGate";
import { ResultsBar } from "@/components/room/ResultsBar";
import { RoomTopBar } from "@/components/room/RoomTopBar";
import { TableStage } from "@/components/room/TableStage";
import { DemoModeBanner } from "@/components/shared/DemoModeBanner";
import { ErrorState } from "@/components/shared/ErrorState";
import { Logo } from "@/components/shared/Logo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRoom } from "@/hooks/useRoom";
import { DEFAULT_DECK } from "@/lib/deck";
import { getErrorMessage } from "@/lib/errors";
import { normalizeRoomCode } from "@/lib/roomCode";
import { cn } from "@/lib/utils";

const STAGE_WIDTH = "max-w-[1100px]";

function SkipToContent() {
  return (
    <a
      href="#main"
      onClick={(event) => {
        // The app uses HashRouter, so a real `#main` navigation would be
        // treated as a route change. Move focus to the main landmark instead.
        event.preventDefault();
        document.getElementById("main")?.focus();
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-ring"
    >
      Skip to content
    </a>
  );
}

/** Minimal chrome for loading, error, and not-joined room states. */
function MinimalTopBar() {
  return (
    <header className="shrink-0 border-b border-border/60 pt-[env(safe-area-inset-top)]">
      <div
        className={`mx-auto flex h-16 w-full ${STAGE_WIDTH} items-center px-4 sm:px-6`}
      >
        <Logo />
      </div>
    </header>
  );
}

function RoomShell({
  header,
  bottom,
  children,
}: {
  header?: ReactNode;
  bottom?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex h-dvh min-h-svh flex-col">
      <SkipToContent />
      {header}
      <DemoModeBanner />
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          // The stage is the only scroller: it may scroll vertically when the
          // expanded ring does not fit, and never leaks horizontal overflow.
          // The stable gutter keeps the stage width constant when the vertical
          // scrollbar toggles; otherwise the ring rescales with the width and
          // the scrollbar flickers every frame.
          "min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain outline-none [scrollbar-gutter:stable]",
          !bottom && "pb-[env(safe-area-inset-bottom)]",
        )}
      >
        {children}
      </main>
      {bottom}
    </div>
  );
}

function RoomSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <p className="sr-only">Loading room…</p>

      <div className="rounded-2xl border border-border bg-card/70 p-5 sm:p-6">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="mt-3 h-8 w-64 max-w-full" />
        <Skeleton className="mt-4 h-8 w-40" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Skeleton className="h-72 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    </div>
  );
}

export function RoomPage() {
  const params = useParams<{ code: string }>();
  const code = normalizeRoomCode(params.code ?? "");
  const room = useRoom(code);
  const navigate = useNavigate();
  const [optimisticVote, setOptimisticVote] = useState<
    string | null | undefined
  >(undefined);
  const snapshot = room.snapshot;
  const deck = snapshot?.joined ? snapshot.room.deck : DEFAULT_DECK;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }
      if (
        document.querySelector(
          '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
        )
      ) {
        return;
      }

      const live = room.snapshot;
      if (!live?.joined || room.pending !== null) return;

      if (live.room.revealed) {
        if (event.key.toLowerCase() === "n" && live.me.isHost) {
          event.preventDefault();
          void handleNewRound();
        }
        return;
      }

      if (/^[0-9]$/.test(event.key)) {
        const index = event.key === "0" ? 9 : Number(event.key) - 1;
        const value = deck[index];
        if (value === undefined) return;
        event.preventDefault();
        void handleVote(value);
        return;
      }

      if (
        event.key.toLowerCase() === "r" &&
        live.me.isHost &&
        live.participants.some((participant) => participant.hasVoted)
      ) {
        event.preventDefault();
        void handleReveal();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  if (room.status === "loading") {
    return (
      <RoomShell header={<MinimalTopBar />}>
        <div
          className={`mx-auto w-full ${STAGE_WIDTH} px-4 py-6 sm:px-6`}
        >
          <RoomSkeleton />
        </div>
      </RoomShell>
    );
  }

  if (room.status === "error" || !snapshot) {
    const notFound =
      room.error?.code === "ROOM_NOT_FOUND" ||
      room.error?.code === "INVALID_CODE";

    return (
      <RoomShell header={<MinimalTopBar />}>
        <div
          className={`mx-auto flex w-full ${STAGE_WIDTH} items-center px-4 py-10 sm:px-6`}
        >
          <ErrorState
            title={notFound ? "Room not found" : "Something went wrong"}
            description={
              notFound
                ? "Check the code or ask for a new invite link."
                : getErrorMessage(room.error)
            }
            action={
              <Button asChild variant="secondary">
                <Link to="/">Back to home</Link>
              </Button>
            }
          />
        </div>
      </RoomShell>
    );
  }

  if (!snapshot.joined) {
    return (
      <RoomShell>
        <div className="flex min-h-full w-full items-center justify-center px-4 py-10 sm:px-6">
          <JoinGate
            room={snapshot.room}
            onJoin={room.join}
            pending={room.pending === "join"}
          />
        </div>
      </RoomShell>
    );
  }

  const myVote =
    optimisticVote !== undefined ? optimisticVote : snapshot.me.vote;
  const voteCount = snapshot.participants.filter(
    (participant) => participant.hasVoted,
  ).length;

  async function handleVote(value: string) {
    const next = myVote === value ? null : value;
    setOptimisticVote(next);

    try {
      if (next === null) await room.clearVote();
      else await room.vote(next);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setOptimisticVote(undefined);
    }
  }

  async function handleClear() {
    setOptimisticVote(null);

    try {
      await room.clearVote();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setOptimisticVote(undefined);
    }
  }

  async function handleReveal() {
    try {
      await room.reveal();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function handleNewRound() {
    try {
      await room.newRound();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function handleTakeHost() {
    try {
      await room.takeHost();
      toast.success("You're the host now.");
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function handleLeave() {
    try {
      await room.leave();
      toast.success("You left the room.");
      navigate("/");
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  return (
    <RoomShell
      header={
        <RoomTopBar
          roomName={snapshot.room.name}
          code={snapshot.room.code}
          realtimeStatus={room.realtimeStatus}
          isHost={snapshot.me.isHost}
          hasOtherParticipants={snapshot.participants.length > 1}
          onLeave={() => void handleLeave()}
        />
      }
      bottom={
        snapshot.room.revealed ? (
          <ResultsBar
            votes={snapshot.votes ?? {}}
            deck={deck}
            isHost={snapshot.me.isHost}
            pending={room.pending}
            onNewRound={handleNewRound}
          />
        ) : (
          <BottomDeck
            deck={deck}
            myVote={myVote}
            pending={room.pending}
            onVote={handleVote}
            onClear={handleClear}
          />
        )
      }
    >
      <div
        className={`mx-auto flex min-h-full w-full ${STAGE_WIDTH} flex-col gap-4 px-4 py-4 sm:px-6`}
      >
        <HostAwayBanner
          canTakeHost={snapshot.room.canTakeHost}
          pending={room.pending === "takeHost"}
          onTakeHost={() => void handleTakeHost()}
        />

        <div className="flex flex-1 items-center justify-center">
          <TableStage
            participants={snapshot.participants}
            meId={snapshot.me.id}
            revealed={snapshot.room.revealed}
            votes={snapshot.votes}
            deck={deck}
            myVote={myVote}
            voteCount={voteCount}
            participantCount={snapshot.participants.length}
            isHost={snapshot.me.isHost}
            pending={room.pending}
            onReveal={handleReveal}
          />
        </div>
      </div>
    </RoomShell>
  );
}
