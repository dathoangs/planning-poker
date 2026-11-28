import { Badge } from "@/components/ui/badge";
import { useBackend } from "@/lib/backend/BackendProvider";

export function DemoModeBanner() {
  const backend = useBackend();
  if (backend.mode !== "local") return null;

  return (
    <div
      role="status"
      className="shrink-0 border-b border-amber-400/30 bg-amber-400/10"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 sm:px-6">
        <Badge
          variant="outline"
          className="border-amber-400/40 bg-amber-400/10 text-amber-200"
        >
          Demo mode
        </Badge>
        <p className="text-xs text-amber-100/80">
          — rooms are stored in this browser. Configure Supabase to sync across
          devices.
        </p>
      </div>
    </div>
  );
}
