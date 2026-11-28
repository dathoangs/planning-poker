import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface HostAwayBannerProps {
  canTakeHost: boolean;
  pending: boolean;
  onTakeHost: () => void;
}

/** Non-alarming prompt shown when the current host has gone quiet. */
export function HostAwayBanner({
  canTakeHost,
  pending,
  onTakeHost,
}: HostAwayBannerProps) {
  if (!canTakeHost) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5"
    >
      <p className="text-sm">The host has been away for a while.</p>
      <Button
        type="button"
        variant="secondary"
        size="xs"
        onClick={onTakeHost}
        disabled={pending}
        className="shrink-0"
      >
        {pending ? (
          <>
            <Loader2 className="animate-spin" aria-hidden="true" />
            Taking over…
          </>
        ) : (
          "Take over as host"
        )}
      </Button>
    </div>
  );
}
