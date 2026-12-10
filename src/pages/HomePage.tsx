import { useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Loader2,
  LogIn,
  Plus,
  Spade,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBackend } from "@/lib/backend/BackendProvider";
import {
  DECK_PRESETS,
  DECK_RULES_MESSAGE,
  DEFAULT_DECK_PRESET_ID,
  parseDeckInput,
  type DeckPresetId,
} from "@/lib/deck";
import { getErrorMessage } from "@/lib/errors";
import { isValidRoomCode, normalizeRoomCode } from "@/lib/roomCode";
import { getSavedName, saveName } from "@/lib/session";

type FormKind = "create" | "join";
type DeckChoice = DeckPresetId | "custom";

interface FormError {
  form: FormKind;
  message: string;
}

const NAME_ERROR = "Enter a name between 1 and 40 characters.";
const ROOM_NAME_ERROR = "Room name must be 60 characters or fewer.";
const CODE_ERROR = "Room codes are 6 characters.";

export function HomePage() {
  const backend = useBackend();
  const navigate = useNavigate();

  const nameInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(() => getSavedName() ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [roomName, setRoomName] = useState("");
  const [deckPreset, setDeckPreset] =
    useState<DeckChoice>(DEFAULT_DECK_PRESET_ID);
  const [customDeck, setCustomDeck] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<FormKind | null>(null);
  const [error, setError] = useState<FormError | null>(null);

  const createError = error?.form === "create" ? error.message : null;
  const joinError = error?.form === "join" ? error.message : null;

  function validateName(): string | null {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 40) {
      setNameError(NAME_ERROR);
      nameInputRef.current?.focus();
      return null;
    }
    setNameError(null);
    return trimmed;
  }

  function resolveDeck(): string[] | null {
    if (deckPreset === "custom") return parseDeckInput(customDeck);

    const preset = DECK_PRESETS.find(
      (candidate) => candidate.id === deckPreset,
    );
    return preset ? [...preset.values] : null;
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);

    const trimmedName = validateName();
    if (!trimmedName) return;

    const trimmedRoomName = roomName.trim();
    if (trimmedRoomName.length > 60) {
      setError({ form: "create", message: ROOM_NAME_ERROR });
      return;
    }

    const deck = resolveDeck();
    if (!deck) {
      setError({ form: "create", message: DECK_RULES_MESSAGE });
      return;
    }

    setPending("create");
    try {
      saveName(trimmedName);
      const { code: createdCode } = await backend.createRoom({
        hostName: trimmedName,
        roomName: trimmedRoomName || undefined,
        deck,
      });
      navigate(`/room/${createdCode}`);
    } catch (cause) {
      setError({ form: "create", message: getErrorMessage(cause) });
    } finally {
      setPending(null);
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);

    const trimmedName = validateName();
    if (!trimmedName) return;

    const normalizedCode = normalizeRoomCode(code);
    if (!isValidRoomCode(normalizedCode)) {
      setError({ form: "join", message: CODE_ERROR });
      return;
    }

    setPending("join");
    try {
      saveName(trimmedName);
      await backend.joinRoom(normalizedCode, trimmedName);
      navigate(`/room/${normalizedCode}`);
    } catch (cause) {
      setError({ form: "join", message: getErrorMessage(cause) });
    } finally {
      setPending(null);
    }
  }

  const busy = pending !== null;

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col items-center text-center">
      <Badge
        variant="outline"
        className="gap-1.5 border-primary/40 bg-primary/10 px-3 py-1 text-primary"
      >
        <Spade className="size-3 fill-current" aria-hidden="true" />
        NO LOGIN · FREE FOREVER
      </Badge>

      <h1 className="mt-5 max-w-3xl text-balance font-display text-4xl font-semibold tracking-tight sm:text-5xl">
        Estimate together. Decide faster.
      </h1>
      <p className="mt-4 max-w-xl text-pretty text-muted-foreground">
        A tiny planning poker room for your team. Share a link, pick your cards,
        and get to a number — no accounts required.
      </p>

      <div className="mt-10 w-full text-left">
        <div className="mx-auto w-full max-w-sm">
          <Label htmlFor="name">Your name</Label>
          <Input
            id="name"
            ref={nameInputRef}
            className="mt-2"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (nameError) setNameError(null);
              if (error) setError(null);
            }}
            placeholder="e.g. Alex"
            autoComplete="name"
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? "name-error" : undefined}
          />
          <p
            id="name-error"
            aria-live="polite"
            className="mt-1.5 min-h-5 text-sm text-destructive"
          >
            {nameError}
          </p>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <Plus className="size-4 text-primary" aria-hidden="true" />
                Start a room
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-3">
              <form onSubmit={handleCreate} className="flex flex-1 flex-col gap-3">
                <div className="grid gap-2">
                  <Label htmlFor="room-name">Room name (optional)</Label>
                  <Input
                    id="room-name"
                    value={roomName}
                    onChange={(event) => {
                      setRoomName(event.target.value);
                      if (error?.form === "create") setError(null);
                    }}
                    placeholder="e.g. Sprint 42 planning"
                    autoComplete="off"
                  />
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="deck-preset">Card deck</Label>
                  <select
                    id="deck-preset"
                    className="h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
                    value={deckPreset}
                    disabled={busy}
                    onChange={(event) => {
                      setDeckPreset(event.target.value as DeckChoice);
                      if (error?.form === "create") setError(null);
                    }}
                  >
                    {DECK_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name} ({preset.values.join(", ")})
                      </option>
                    ))}
                    <option value="custom">Custom…</option>
                  </select>
                </div>

                {deckPreset === "custom" ? (
                  <div className="grid gap-2">
                    <Label htmlFor="custom-deck">Custom cards</Label>
                    <Input
                      id="custom-deck"
                      value={customDeck}
                      onChange={(event) => {
                        setCustomDeck(event.target.value);
                        if (error?.form === "create") setError(null);
                      }}
                      placeholder="e.g. 0, 1, 2, 3, 5, 8, 13"
                      autoComplete="off"
                      aria-describedby="custom-deck-hint"
                      disabled={busy}
                    />
                    <p
                      id="custom-deck-hint"
                      className="text-xs text-muted-foreground"
                    >
                      {DECK_RULES_MESSAGE}
                    </p>
                  </div>
                ) : null}

                <p
                  aria-live="polite"
                  className="min-h-5 text-sm text-destructive"
                >
                  {createError}
                </p>

                <Button
                  type="submit"
                  className="mt-auto w-full justify-between"
                  disabled={busy}
                >
                  {pending === "create" ? (
                    <>
                      <Loader2 className="animate-spin" aria-hidden="true" />
                      Creating…
                    </>
                  ) : (
                    <>
                      Create room
                      <ArrowRight aria-hidden="true" />
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <LogIn className="size-4 text-primary" aria-hidden="true" />
                Join a room
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-3">
              <form onSubmit={handleJoin} className="flex flex-1 flex-col gap-3">
                <div className="grid gap-2">
                  <Label htmlFor="room-code">Room code</Label>
                  <Input
                    id="room-code"
                    value={code}
                    onChange={(event) => {
                      setCode(normalizeRoomCode(event.target.value));
                      if (error?.form === "join") setError(null);
                    }}
                    placeholder="ABC234"
                    maxLength={6}
                    spellCheck={false}
                    autoComplete="off"
                    autoCapitalize="characters"
                    inputMode="text"
                    className="font-mono uppercase tracking-widest"
                  />
                </div>

                <p
                  aria-live="polite"
                  className="min-h-5 text-sm text-destructive"
                >
                  {joinError}
                </p>

                <Button
                  type="submit"
                  variant="secondary"
                  className="mt-auto w-full justify-between"
                  disabled={busy}
                >
                  {pending === "join" ? (
                    <>
                      <Loader2 className="animate-spin" aria-hidden="true" />
                      Joining…
                    </>
                  ) : (
                    <>
                      Join room
                      <ArrowRight aria-hidden="true" />
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Your name is saved in this browser.
        </p>
        <p className="mt-8 text-center text-sm text-muted-foreground">
          Custom decks · Hidden votes · Realtime
        </p>
      </div>
    </section>
  );
}
