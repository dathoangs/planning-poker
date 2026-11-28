import { useCallback, useEffect, useRef, useState } from "react";
import { useBackend } from "@/lib/backend/BackendProvider";
import {
  BackendError,
  type RealtimeStatus,
  type RoomSnapshot,
} from "@/lib/backend/types";
import { isValidRoomCode, normalizeRoomCode } from "@/lib/roomCode";

export interface UseRoomResult {
  code: string;
  snapshot: RoomSnapshot | null;
  status: "loading" | "error" | "ready";
  error: BackendError | null;
  pending: string | null;
  realtimeStatus: RealtimeStatus;
  refresh: () => Promise<void>;
  join: (name: string) => Promise<void>;
  vote: (value: string) => Promise<void>;
  clearVote: () => Promise<void>;
  reveal: () => Promise<void>;
  newRound: () => Promise<void>;
  leave: () => Promise<void>;
  takeHost: () => Promise<void>;
}

const HEARTBEAT_INTERVAL_MS = 30_000;
const REFRESH_DEBOUNCE_MS = 150;

function asBackendError(error: unknown): BackendError {
  return error instanceof BackendError ? error : new BackendError("UNKNOWN");
}

/**
 * Owns the room state machine: initial snapshot, realtime invalidation,
 * heartbeat, and user actions. The backend is the single source of truth.
 */
export function useRoom(code: string): UseRoomResult {
  const backend = useBackend();
  const normalizedCode = normalizeRoomCode(code);
  const validCode = isValidRoomCode(normalizedCode);

  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [status, setStatus] = useState<"loading" | "error" | "ready">(
    validCode ? "loading" : "error",
  );
  const [error, setError] = useState<BackendError | null>(
    validCode ? null : new BackendError("INVALID_CODE"),
  );
  const [pending, setPending] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] =
    useState<RealtimeStatus>("connecting");

  const snapshotRef = useRef<RoomSnapshot | null>(null);
  const requestIdRef = useRef(0);

  const load = useCallback(
    async (silent: boolean) => {
      const requestId = ++requestIdRef.current;
      if (!silent) {
        setStatus("loading");
        setError(null);
      }

      try {
        const next = await backend.getRoom(normalizedCode);
        if (requestId !== requestIdRef.current) return;
        snapshotRef.current = next;
        setSnapshot(next);
        setError(null);
        setStatus("ready");
      } catch (cause) {
        if (requestId !== requestIdRef.current) return;
        const backendError = asBackendError(cause);
        if (!silent) {
          setError(backendError);
          setStatus("error");
        }
        throw backendError;
      }
    },
    [backend, normalizedCode],
  );

  const refresh = useCallback(async () => {
    await load(snapshotRef.current !== null);
  }, [load]);

  // Initial load, reset when the code or backend changes.
  useEffect(() => {
    if (!validCode) {
      requestIdRef.current += 1;
      snapshotRef.current = null;
      setSnapshot(null);
      setError(new BackendError("INVALID_CODE"));
      setStatus("error");
      setRealtimeStatus("connecting");
      return;
    }

    snapshotRef.current = null;
    setSnapshot(null);
    setRealtimeStatus("connecting");
    void load(false).catch(() => {});

    return () => {
      requestIdRef.current += 1;
    };
  }, [load, validCode]);

  const joined = snapshot?.joined === true;

  // Realtime invalidation: debounce bursts, then refetch the snapshot.
  useEffect(() => {
    if (!joined) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = backend.subscribe(normalizedCode, {
      onChange: () => {
        if (timer !== undefined) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = undefined;
          void load(true).catch(() => {});
        }, REFRESH_DEBOUNCE_MS);
      },
      onStatus: (next) => setRealtimeStatus(next),
    });

    return () => {
      if (timer !== undefined) clearTimeout(timer);
      unsubscribe();
    };
  }, [backend, joined, load, normalizedCode]);

  // Keep the participant marked online while joined.
  useEffect(() => {
    if (!joined) return;

    const interval = setInterval(() => {
      // Refresh after our own heartbeat: self-notifications are ignored, so
      // without this poll the UI never notices other participants going away.
      void backend
        .heartbeat(normalizedCode)
        .then(() => refresh())
        .catch(() => {});
    }, HEARTBEAT_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [backend, joined, normalizedCode, refresh]);

  const runAction = useCallback(
    async (label: string, action: () => Promise<void>) => {
      setPending(label);
      try {
        await action();
        await refresh();
      } catch (cause) {
        throw asBackendError(cause);
      } finally {
        setPending(null);
      }
    },
    [refresh],
  );

  const join = useCallback(
    (name: string) => runAction("join", () => backend.joinRoom(normalizedCode, name)),
    [backend, normalizedCode, runAction],
  );

  const vote = useCallback(
    (value: string) =>
      runAction("vote", () => backend.castVote(normalizedCode, value)),
    [backend, normalizedCode, runAction],
  );

  const clearVote = useCallback(
    () => runAction("clearVote", () => backend.clearVote(normalizedCode)),
    [backend, normalizedCode, runAction],
  );

  const reveal = useCallback(
    () => runAction("reveal", () => backend.revealVotes(normalizedCode)),
    [backend, normalizedCode, runAction],
  );

  const newRound = useCallback(
    () => runAction("newRound", () => backend.newRound(normalizedCode)),
    [backend, normalizedCode, runAction],
  );

  const leave = useCallback(
    () => runAction("leave", () => backend.leaveRoom(normalizedCode)),
    [backend, normalizedCode, runAction],
  );

  const takeHost = useCallback(
    () => runAction("takeHost", () => backend.takeHost(normalizedCode)),
    [backend, normalizedCode, runAction],
  );

  return {
    code: normalizedCode,
    snapshot,
    status,
    error,
    pending,
    realtimeStatus,
    refresh,
    join,
    vote,
    clearVote,
    reveal,
    newRound,
    leave,
    takeHost,
  };
}
