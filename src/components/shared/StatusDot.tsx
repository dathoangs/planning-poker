import type { RealtimeStatus } from "@/lib/backend/types";
import { cn } from "@/lib/utils";

const STATUS_CONFIG: Record<
  RealtimeStatus,
  { label: string; dot: string; text: string; pulse?: boolean }
> = {
  live: {
    label: "Live",
    dot: "bg-accent",
    text: "text-accent",
    pulse: true,
  },
  reconnecting: {
    label: "Reconnecting…",
    dot: "bg-primary",
    text: "text-primary",
  },
  offline: {
    label: "Offline",
    dot: "bg-destructive",
    text: "text-destructive",
  },
  connecting: {
    label: "Connecting…",
    dot: "bg-muted-foreground",
    text: "text-muted-foreground",
  },
};

export function StatusDot({
  status,
  demo = false,
}: {
  status: RealtimeStatus;
  demo?: boolean;
}) {
  const config = STATUS_CONFIG[status];

  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-medium"
      title={demo ? "Rooms sync in this browser only." : undefined}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full",
          config.dot,
          config.pulse && "animate-pulse motion-reduce:animate-none",
        )}
      />
      <span className={config.text}>{config.label}</span>
    </span>
  );
}
