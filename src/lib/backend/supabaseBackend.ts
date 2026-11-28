import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_DECK } from "@/lib/deck";
import { normalizeRoomCode } from "@/lib/roomCode";
import {
  ensureAnonymousSession,
  mapSupabaseError,
  supabase,
} from "@/lib/supabase";
import {
  BackendError,
  type Backend,
  type BackendMode,
  type CreateRoomInput,
  type RealtimeStatus,
  type RoomSnapshot,
} from "./types";

const DEFAULT_ROOM_NAME = "Planning Poker";
const CHANGE_DEBOUNCE_MS = 150;

/**
 * Supabase-backed implementation of the frozen backend contract.
 * All writes go through RPCs; the client only reads snapshots.
 */
export class SupabaseBackend implements Backend {
  readonly mode: BackendMode = "supabase";
  private readonly client: SupabaseClient;

  constructor(client: SupabaseClient | null = supabase) {
    if (!client) {
      throw new BackendError("AUTH_REQUIRED", "Supabase is not configured");
    }
    this.client = client;
  }

  /** Cached anonymous session; no promise is created in the constructor. */
  private ready(): Promise<void> {
    return ensureAnonymousSession(this.client);
  }

  private async rpc<T>(
    name: string,
    args: Record<string, unknown>,
  ): Promise<T> {
    const { data, error } = await this.client.rpc(name, args);
    if (error) throw mapSupabaseError(error);
    return data as T;
  }

  async createRoom(input: CreateRoomInput): Promise<{ code: string }> {
    await this.ready();
    const code = await this.rpc<string>("create_room", {
      p_host_name: input.hostName,
      p_room_name: input.roomName ?? DEFAULT_ROOM_NAME,
      // `null` lets the RPC apply the default Fibonacci deck.
      p_deck: input.deck ?? null,
    });
    return { code };
  }

  async joinRoom(code: string, name: string): Promise<void> {
    await this.ready();
    await this.rpc("join_room", {
      p_code: normalizeRoomCode(code),
      p_name: name,
    });
  }

  /** Read-only: the snapshot is the single source of truth. */
  async getRoom(code: string): Promise<RoomSnapshot> {
    await this.ready();
    const snapshot = await this.rpc<RoomSnapshot>("get_room_state", {
      p_code: normalizeRoomCode(code),
    });

    // Older deployments may receive a snapshot before migration 0003 is
    // applied; keep the room usable with the default deck.
    if (snapshot.joined && !Array.isArray(snapshot.room.deck)) {
      snapshot.room.deck = [...DEFAULT_DECK];
    }

    return snapshot;
  }

  subscribe(
    code: string,
    handlers: {
      onChange: () => void;
      onStatus?: (status: RealtimeStatus) => void;
    },
  ): () => void {
    const normalizedCode = normalizeRoomCode(code);
    let cleanup = () => {};
    let cancelled = false;

    void (async () => {
      try {
        await this.ready();
        const snapshot = await this.getRoom(normalizedCode);
        if (cancelled || !snapshot.joined) return;

        const roomId = snapshot.room.id;
        let timer: ReturnType<typeof setTimeout> | null = null;

        // Every mutation touches `rooms.last_activity_at`, so one table signal
        // is enough. Payloads are ignored; the snapshot is refetched instead.
        const notify = () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => handlers.onChange(), CHANGE_DEBOUNCE_MS);
        };

        const channel = this.client
          .channel(`room:${roomId}`)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "rooms",
              filter: `id=eq.${roomId}`,
            },
            notify,
          )
          .subscribe((status) => {
            const state: string = status;
            if (cancelled) return;

            if (state === "SUBSCRIBED") {
              handlers.onStatus?.("live");
            } else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
              handlers.onStatus?.("reconnecting");
              notify();
            } else if (state === "CLOSED") {
              handlers.onStatus?.("offline");
            }
          });

        cleanup = () => {
          if (timer) clearTimeout(timer);
          void this.client.removeChannel(channel);
        };
      } catch {
        if (!cancelled) handlers.onStatus?.("offline");
      }
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
  }

  async castVote(code: string, value: string): Promise<void> {
    await this.ready();
    await this.rpc("cast_vote", {
      p_code: normalizeRoomCode(code),
      p_value: value,
    });
  }

  async clearVote(code: string): Promise<void> {
    await this.ready();
    await this.rpc("clear_vote", { p_code: normalizeRoomCode(code) });
  }

  async revealVotes(code: string): Promise<void> {
    await this.ready();
    await this.rpc("reveal_votes", { p_code: normalizeRoomCode(code) });
  }

  async newRound(code: string): Promise<void> {
    await this.ready();
    await this.rpc("new_round", { p_code: normalizeRoomCode(code) });
  }

  async leaveRoom(code: string): Promise<void> {
    await this.ready();
    await this.rpc("leave_room", { p_code: normalizeRoomCode(code) });
  }

  async takeHost(code: string): Promise<void> {
    await this.ready();
    await this.rpc("take_host", { p_code: normalizeRoomCode(code) });
  }

  async heartbeat(code: string): Promise<void> {
    await this.ready();
    await this.rpc("heartbeat", { p_code: normalizeRoomCode(code) });
  }
}
