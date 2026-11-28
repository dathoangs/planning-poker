import { useState } from "react";
import { LogOut, MoreHorizontal } from "lucide-react";
import { CopyButton } from "@/components/shared/CopyButton";
import { Logo } from "@/components/shared/Logo";
import { StatusDot } from "@/components/shared/StatusDot";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBackend } from "@/lib/backend/BackendProvider";
import type { RealtimeStatus } from "@/lib/backend/types";
import { getInviteUrl } from "@/lib/roomInvite";

export interface RoomTopBarProps {
  roomName: string;
  code: string;
  realtimeStatus: RealtimeStatus;
  isHost: boolean;
  /** Whether another participant will inherit the host role on leave. */
  hasOtherParticipants: boolean;
  onLeave: () => void;
}

/** Compact 64px room chrome: identity, realtime status, invite, menu. */
export function RoomTopBar({
  roomName,
  code,
  realtimeStatus,
  isHost,
  hasOtherParticipants,
  onLeave,
}: RoomTopBarProps) {
  const backend = useBackend();
  const [leaveOpen, setLeaveOpen] = useState(false);

  return (
    <header className="shrink-0 border-b border-border/60 bg-background pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-16 w-full max-w-[1100px] items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <Logo className="shrink-0 [&>span:last-child]:hidden sm:[&>span:last-child]:inline" />

        <h1
          className="min-w-0 flex-1 truncate font-display text-lg font-semibold tracking-tight"
          title={roomName}
        >
          {roomName}
        </h1>

        <span className="shrink-0">
          <StatusDot
            status={realtimeStatus}
            demo={backend.mode === "local"}
          />
        </span>

        <span
          className="hidden shrink-0 rounded-md border border-border bg-background/60 px-2 py-0.5 font-mono text-xs tracking-[0.2em] md:inline-flex"
          title="Room code"
        >
          {code}
        </span>
        <CopyButton
          value={getInviteUrl(code)}
          label="Copy invite link"
          variant="secondary"
          size="sm"
          showLabel
          className="shrink-0 [&>span]:hidden sm:[&>span]:inline"
        />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Room menu"
            >
              <MoreHorizontal aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setLeaveOpen(true)}>
              <LogOut aria-hidden="true" />
              Leave room
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AlertDialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave this room?</AlertDialogTitle>
            <AlertDialogDescription>
              Your vote will be removed. You can rejoin with the code.
              {isHost && hasOtherParticipants
                ? " You'll hand off host to the next participant."
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onLeave}>Leave</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </header>
  );
}
