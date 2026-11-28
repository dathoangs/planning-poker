import { DEFAULT_DECK, isValueInDeck, normalizeDeck } from "@/lib/deck";
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
} from "@/lib/roomCode";
import { getOrCreateUserId } from "@/lib/session";
import {
  BackendError,
  type Backend,
  type BackendMode,
  type CreateRoomInput,
  type ParticipantView,
  type RealtimeStatus,
  type RoomSnapshot,
  type RoomView,
} from "@/lib/backend/types";

const ROOM_KEY_PREFIX = "pp:room:";
const CREATE_LOG_KEY = "pp:create-log";
const DEFAULT_ROOM_NAME = "Planning Poker";
const MAX_ROOMS_PER_HOUR = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const ROOM_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ONLINE_WINDOW_MS = 90 * 1000;
const HOST_AWAY_WINDOW_MS = 2 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 10;
const BUS_EVENT = "pp:room-changed";

interface RoomChangeDetail {
  code: string;
  source: string;
}

interface RoomChangeMessage extends RoomChangeDetail {
  type: "changed";
}

/** Instances in the same JS context (same tab, tests) share this bus. */
const changeBus: EventTarget | undefined =
  typeof EventTarget !== "undefined" ? new EventTarget() : undefined;

function createInstanceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `local-${Math.random().toString(36).slice(2)}`;
}

function isRoomChangeMessage(value: unknown): value is RoomChangeMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<RoomChangeMessage>;
  return (
    message.type === "changed" &&
    typeof message.code === "string" &&
    typeof message.source === "string"
  );
}

export interface LocalParticipantRecord {
  id: string;
  name: string;
  joinedAt: string;
  lastSeenAt: string;
}

export interface LocalVoteRecord {
  participantId: string;
  value: string;
  updatedAt: string;
}

export interface LocalRoomRecord {
  code: string;
  name: string;
  hostId: string;
  revealed: boolean;
  createdAt: string;
  lastActivityAt: string;
  participants: Record<string, LocalParticipantRecord>;
  votes: Record<string, LocalVoteRecord>;
  /** Missing on rooms stored before custom decks; `readRoom` backfills it. */
  deck: string[];
}

export interface LocalBackendOptions {
  storage?: Storage;
  userId?: string;
  now?: () => Date;
}

function getDefaultStorage(): Storage | undefined {
  try {
    return typeof window !== "undefined" ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Multi-tab demo backend persisted in localStorage.
 * Each tab is a distinct participant because the default user ID is per-tab.
 */
export class LocalBackend implements Backend {
  readonly mode: BackendMode = "local";

  private readonly storage: Storage | undefined;
  private readonly userId: string;
  private readonly now: () => Date;
  private readonly instanceId = createInstanceId();
  private readonly channelSubscriptions = new Set<{
    code: string;
    channel: BroadcastChannel;
  }>();

  constructor(options: LocalBackendOptions = {}) {
    this.storage = options.storage ?? getDefaultStorage();
    this.userId = options.userId ?? getOrCreateUserId();
    this.now = options.now ?? (() => new Date());
  }

  async createRoom(input: CreateRoomInput): Promise<{ code: string }> {
    const hostName = this.validateName(input.hostName);
    const roomName = this.validateRoomName(input.roomName);
    const deck = this.validateDeck(input.deck);
    const now = this.now();

    this.assertCreateRateLimit(now);
    this.cleanupExpiredRooms(now);

    const code = this.allocateCode();
    const timestamp = now.toISOString();
    const record: LocalRoomRecord = {
      code,
      name: roomName,
      hostId: this.userId,
      revealed: false,
      createdAt: timestamp,
      lastActivityAt: timestamp,
      participants: {
        [this.userId]: {
          id: this.userId,
          name: hostName,
          joinedAt: timestamp,
          lastSeenAt: timestamp,
        },
      },
      votes: {},
      deck,
    };

    this.writeRoom(record);
    this.notify(code);
    return { code };
  }

  async joinRoom(code: string, name: string): Promise<void> {
    const room = this.requireRoom(code);
    const participantName = this.validateName(name);
    const now = this.now().toISOString();

    const duplicateName = Object.values(room.participants).some(
      (participant) =>
        participant.id !== this.userId &&
        participant.name.toLowerCase() === participantName.toLowerCase(),
    );
    if (duplicateName) throw new BackendError("NAME_TAKEN");

    const existing = room.participants[this.userId];
    if (existing) {
      existing.name = participantName;
      existing.lastSeenAt = now;
    } else {
      if (Object.keys(room.participants).length === 0) {
        room.hostId = this.userId;
      }
      room.participants[this.userId] = {
        id: this.userId,
        name: participantName,
        joinedAt: now,
        lastSeenAt: now,
      };
    }

    room.lastActivityAt = now;
    this.writeRoom(room);
    this.notify(room.code);
  }

  async getRoom(code: string): Promise<RoomSnapshot> {
    const room = this.requireRoom(code);
    const now = this.now();
    const serverTime = now.toISOString();
    const me = room.participants[this.userId];

    if (!me) {
      return {
        joined: false,
        room: { code: room.code, name: room.name },
        serverTime,
      };
    }

    const nowMs = now.getTime();
    const host = room.participants[room.hostId];
    const canTakeHost =
      this.userId !== room.hostId &&
      (!host || nowMs - Date.parse(host.lastSeenAt) > HOST_AWAY_WINDOW_MS);

    const roomView: RoomView = {
      id: room.code,
      code: room.code,
      name: room.name,
      revealed: room.revealed,
      hostId: room.hostId,
      canTakeHost,
      createdAt: room.createdAt,
      deck: room.deck,
    };

    const hostRank = (participant: LocalParticipantRecord) =>
      participant.id === room.hostId ? 0 : 1;

    const participants: ParticipantView[] = Object.values(room.participants)
      .sort(
        (a, b) =>
          hostRank(a) - hostRank(b) ||
          a.joinedAt.localeCompare(b.joinedAt) ||
          a.name.localeCompare(b.name),
      )
      .map((participant) => ({
        id: participant.id,
        name: participant.name,
        isHost: participant.id === room.hostId,
        hasVoted: participant.id in room.votes,
        online: nowMs - Date.parse(participant.lastSeenAt) < ONLINE_WINDOW_MS,
        joinedAt: participant.joinedAt,
      }));

    const votes = room.revealed
      ? Object.fromEntries(
          Object.values(room.votes).map((vote) => [
            vote.participantId,
            vote.value,
          ]),
        )
      : null;

    return {
      joined: true,
      room: roomView,
      me: {
        id: me.id,
        name: me.name,
        isHost: me.id === room.hostId,
        vote: room.votes[me.id]?.value ?? null,
      },
      participants,
      votes,
      serverTime,
    };
  }

  subscribe(
    code: string,
    handlers: {
      onChange: () => void;
      onStatus?: (status: RealtimeStatus) => void;
    },
  ): () => void {
    const normalizedCode = normalizeRoomCode(code);

    const onBusChange = (event: Event) => {
      const detail = (event as CustomEvent<RoomChangeDetail>).detail;
      if (!detail || detail.code !== normalizedCode) return;
      if (detail.source === this.instanceId) return;
      handlers.onChange();
    };
    changeBus?.addEventListener(BUS_EVENT, onBusChange);

    let subscription:
      | { code: string; channel: BroadcastChannel }
      | undefined;
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(`${ROOM_KEY_PREFIX}${normalizedCode}`);
      subscription = { code: normalizedCode, channel };
      this.channelSubscriptions.add(subscription);

      channel.addEventListener("message", (event: MessageEvent<unknown>) => {
        const message = event.data;
        if (!isRoomChangeMessage(message)) return;
        if (
          message.code !== normalizedCode ||
          message.source === this.instanceId
        ) {
          return;
        }
        handlers.onChange();
      });
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key !== `${ROOM_KEY_PREFIX}${normalizedCode}`) return;
      handlers.onChange();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("storage", onStorage);
    }

    handlers.onStatus?.("live");

    let active = true;
    return () => {
      if (!active) return;
      active = false;
      changeBus?.removeEventListener(BUS_EVENT, onBusChange);
      if (subscription) {
        this.channelSubscriptions.delete(subscription);
        subscription.channel.close();
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
      }
    };
  }

  async leaveRoom(code: string): Promise<void> {
    const room = this.requireRoom(code);
    if (!room.participants[this.userId]) {
      throw new BackendError("NOT_JOINED");
    }

    delete room.participants[this.userId];
    delete room.votes[this.userId];

    if (room.hostId === this.userId) {
      const nextHost = Object.values(room.participants).sort(
        (a, b) =>
          a.joinedAt.localeCompare(b.joinedAt) || a.name.localeCompare(b.name),
      )[0];
      if (nextHost) room.hostId = nextHost.id;
    }

    room.lastActivityAt = this.now().toISOString();
    this.writeRoom(room);
    this.notify(room.code);
  }

  async castVote(code: string, value: string): Promise<void> {
    const room = this.requireRoom(code);
    this.requireParticipant(room);
    if (room.revealed) throw new BackendError("ROOM_REVEALED");
    if (!isValueInDeck(value, room.deck)) {
      throw new BackendError("INVALID_VOTE");
    }

    const timestamp = this.now().toISOString();
    room.votes[this.userId] = {
      participantId: this.userId,
      value,
      updatedAt: timestamp,
    };
    room.lastActivityAt = timestamp;
    this.writeRoom(room);
    this.notify(room.code);
  }

  async clearVote(code: string): Promise<void> {
    const room = this.requireRoom(code);
    this.requireParticipant(room);
    if (room.revealed) throw new BackendError("ROOM_REVEALED");

    if (room.votes[this.userId]) {
      delete room.votes[this.userId];
      room.lastActivityAt = this.now().toISOString();
      this.writeRoom(room);
      this.notify(room.code);
    }
  }

  async revealVotes(code: string): Promise<void> {
    const room = this.requireRoom(code);
    this.requireParticipant(room);
    if (room.hostId !== this.userId) throw new BackendError("NOT_HOST");

    room.revealed = true;
    room.lastActivityAt = this.now().toISOString();
    this.writeRoom(room);
    this.notify(room.code);
  }

  async newRound(code: string): Promise<void> {
    const room = this.requireRoom(code);
    this.requireParticipant(room);
    if (room.hostId !== this.userId) throw new BackendError("NOT_HOST");

    room.votes = {};
    room.revealed = false;
    room.lastActivityAt = this.now().toISOString();
    this.writeRoom(room);
    this.notify(room.code);
  }

  async takeHost(code: string): Promise<void> {
    const room = this.requireRoom(code);
    this.requireParticipant(room);
    if (room.hostId === this.userId) return;

    const host = room.participants[room.hostId];
    const now = this.now();
    const hostIsAway =
      !host || now.getTime() - Date.parse(host.lastSeenAt) > HOST_AWAY_WINDOW_MS;
    if (!hostIsAway) throw new BackendError("HOST_ACTIVE");

    room.hostId = this.userId;
    room.lastActivityAt = now.toISOString();
    this.writeRoom(room);
    this.notify(room.code);
  }

  async heartbeat(code: string): Promise<void> {
    const room = this.requireRoom(code);
    const participant = this.requireParticipant(room);

    const timestamp = this.now().toISOString();
    participant.lastSeenAt = timestamp;
    room.lastActivityAt = timestamp;
    this.writeRoom(room);
    this.notify(room.code);
  }

  private requireParticipant(room: LocalRoomRecord): LocalParticipantRecord {
    const participant = room.participants[this.userId];
    if (!participant) throw new BackendError("NOT_JOINED");
    return participant;
  }

  private notify(code: string): void {
    if (changeBus && typeof CustomEvent !== "undefined") {
      changeBus.dispatchEvent(
        new CustomEvent<RoomChangeDetail>(BUS_EVENT, {
          detail: { code, source: this.instanceId },
        }),
      );
    }

    for (const subscription of this.channelSubscriptions) {
      if (subscription.code !== code) continue;
      try {
        subscription.channel.postMessage({
          type: "changed",
          code,
          source: this.instanceId,
        } satisfies RoomChangeMessage);
      } catch {
        // The channel may already be closed during teardown.
      }
    }
  }

  private requireRoom(code: string): LocalRoomRecord {
    const normalized = normalizeRoomCode(code);
    if (!isValidRoomCode(normalized)) throw new BackendError("INVALID_CODE");

    const room = this.readRoom(normalized);
    if (!room) throw new BackendError("ROOM_NOT_FOUND");
    return room;
  }

  private allocateCode(): string {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      const code = generateRoomCode();
      if (!this.readRoom(code)) return code;
    }
    throw new BackendError("UNKNOWN", "Could not allocate a unique room code");
  }

  private assertCreateRateLimit(now: Date): void {
    const cutoff = now.getTime() - RATE_LIMIT_WINDOW_MS;
    const recent = this.readCreateLog().filter((timestamp) => {
      const time = Date.parse(timestamp);
      return Number.isFinite(time) && time > cutoff;
    });

    if (recent.length >= MAX_ROOMS_PER_HOUR) {
      throw new BackendError("RATE_LIMITED");
    }

    recent.push(now.toISOString());
    this.write(CREATE_LOG_KEY, recent);
  }

  private cleanupExpiredRooms(now: Date): void {
    const storage = this.storage;
    if (!storage) return;

    const cutoff = now.getTime() - ROOM_TTL_MS;
    const keys: string[] = [];
    try {
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key?.startsWith(ROOM_KEY_PREFIX)) keys.push(key);
      }
    } catch {
      return;
    }

    for (const key of keys) {
      const room = this.readRoom(key.slice(ROOM_KEY_PREFIX.length));
      const lastActivity = room ? Date.parse(room.lastActivityAt) : Number.NaN;
      if (room && Number.isFinite(lastActivity) && lastActivity >= cutoff) {
        continue;
      }
      try {
        storage.removeItem(key);
      } catch {
        // Storage is unavailable; nothing more to do.
      }
    }
  }

  private readCreateLog(): string[] {
    const log = this.read<string[]>(CREATE_LOG_KEY);
    return Array.isArray(log)
      ? log.filter((entry): entry is string => typeof entry === "string")
      : [];
  }

  private readRoom(code: string): LocalRoomRecord | null {
    const room = this.read<LocalRoomRecord>(`${ROOM_KEY_PREFIX}${code}`);
    if (!room) return null;

    // Rooms created before custom decks have no deck; fall back to Fibonacci.
    const deck = Array.isArray(room.deck) ? normalizeDeck(room.deck) : null;
    room.deck = deck ?? [...DEFAULT_DECK];
    return room;
  }

  private writeRoom(room: LocalRoomRecord): void {
    this.write(`${ROOM_KEY_PREFIX}${room.code}`, room);
  }

  private read<T>(key: string): T | null {
    try {
      const raw = this.storage?.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: unknown): void {
    try {
      this.storage?.setItem(key, JSON.stringify(value));
    } catch {
      // Quota exceeded or storage blocked: mutations still succeed in memory-free mode.
    }
  }

  private validateName(name: string): string {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 40) {
      throw new BackendError("INVALID_NAME");
    }
    return trimmed;
  }

  private validateRoomName(name: string | undefined): string {
    const trimmed = name?.trim() ?? "";
    if (trimmed.length === 0) return DEFAULT_ROOM_NAME;
    if (trimmed.length > 60) throw new BackendError("INVALID_ROOM_NAME");
    return trimmed;
  }

  private validateDeck(deck: string[] | undefined): string[] {
    if (deck === undefined) return [...DEFAULT_DECK];
    const normalized = normalizeDeck(deck);
    if (!normalized) throw new BackendError("INVALID_DECK");
    return normalized;
  }
}
