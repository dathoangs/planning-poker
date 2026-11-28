import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { RoomPreview } from "@/lib/backend/types";
import { getErrorMessage } from "@/lib/errors";
import { getSavedName, saveName } from "@/lib/session";

const NAME_ERROR = "Enter a name between 1 and 40 characters.";

export interface JoinGateProps {
  room: RoomPreview;
  onJoin: (name: string) => Promise<void>;
  pending: boolean;
}

/** Name form shown to visitors who open an invite link without a session. */
export function JoinGate({ room, onJoin, pending }: JoinGateProps) {
  const [name, setName] = useState(() => getSavedName() ?? "");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 40) {
      setError(NAME_ERROR);
      return;
    }

    setError(null);
    try {
      saveName(trimmed);
      await onJoin(trimmed);
    } catch (cause) {
      setError(getErrorMessage(cause));
    }
  }

  return (
    <Card className="w-full max-w-md rounded-2xl border-border/70 bg-card/95 py-0 shadow-2xl shadow-black/40">
      <CardContent className="p-6 sm:p-8">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Room {room.code}
        </p>
        <h1
          className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl"
          title={room.name}
        >
          Join {room.name}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Enter your name to join.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-3">
          <div className="grid gap-2">
            <Label htmlFor="join-name">Your name</Label>
            <Input
              id="join-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Alex"
              autoComplete="name"
              maxLength={40}
              disabled={pending}
            />
          </div>

          <p aria-live="polite" className="min-h-5 text-sm text-destructive">
            {error}
          </p>

          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                Joining…
              </>
            ) : (
              "Join room"
            )}
          </Button>
        </form>

        <Button asChild variant="link" className="mt-3 w-full">
          <Link to="/">Back to home</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
