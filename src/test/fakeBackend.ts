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
import { DEFAULT_DECK, isValueInDeck, normalizeDeck } from "@/lib/deck";
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
} from "@/lib/roomCode";

const DEFAULT_CODE = "ABC234";
const DEFAULT_ROOM_NAME = "Sprint 42 planning";
const DEFAULT_HOST_ID = "u1";
const DEFAULT_GUEST_ID = "u2";
const ONLINE_WINDOW_MS = 90_000;
const HOST_AWAY_WINDOW_MS = 120_000;

interface FakeParticipant {
  id: string;
  name: string;
  joinedAt: string;
  lastSeenAt: string;
}

interface FakeVote {
  participantId: string;
  value: string;
  updatedAt: string;
}

export interface FakeBackend extends Backend {
  /** Switches the identity returned as `me`; `null` means not joined. */
  setMeId(id: string | null): void;
  /** Overrides the revealed flag without host checks. */
  setRevealed(revealed: boolean): void;
  /** Replaces the room deck without re-creating the room. */
  setDeck(deck: string[]): void;
  /** Backdates a participant's last-seen time to simulate away/offline. */
  setLastSeenAt(participantId: string, lastSeenAt: Date): void;
  /** Notifies subscribers, simulating a realtime invalidation. */
  emit(): void;
}

class InMemoryBackend implements FakeBackend {
  readonly mode: BackendMode = "local";

  private code = DEFAULT_CODE;
  private roomId = "room-abc234";
  private name = DEFAULT_ROOM_NAME;
  private hostId = DEFAULT_HOST_ID;
  private revealed = false;
  private createdAt = new Date().toISOString();
  private deck: string[] = [...DEFAULT_DECK];
  private participants = new Map<string, FakeParticipant>();
  private votes = new Map<string, FakeVote>();
  private meId: string | null = DEFAULT_HOST_ID;
  private listeners = new Set<() => void>();

  constructor() {
    const now = Date.now();
    this.participants.set(DEFAULT_HOST_ID, {
      id: DEFAULT_HOST_ID,
      name: "Alex",
      joinedAt: new Date(now - 60_000).toISOString(),
      lastSeenAt: new Date(now).toISOString(),
    });
    this.participants.set(DEFAULT_GUEST_ID, {
      id: DEFAULT_GUEST_ID,
      name: "Sam",
      joinedAt: new Date(now - 30_000).toISOString(),
      lastSeenAt: new Date(now).toISOString(),
    });
  }

  async createRoom(input: CreateRoomInput): Promise<{ code: string }> {
    const hostName = this.validateName(input.hostName);
    const roomName = this.validateRoomName(input.roomName);
    const deck =
      input.deck === undefined ? [...DEFAULT_DECK] : normalizeDeck(input.deck);
    if (!deck) throw new BackendError("INVALID_DECK");
    const now = new Date().toISOString();

    this.code = generateRoomCode();
    this.roomId = `room-${this.code.toLowerCase()}`;
    this.name = roomName;
    this.hostId = "host";
    this.meId = "host";
    this.revealed = false;
    this.deck = deck;
    this.createdAt = now;
    this.participants = new Map([
      ["host", { id: "host", name: hostName, joinedAt: now, lastSeenAt: now }],
    ]);
    this.votes = new Map();

    return { code: this.code };
  }

  async joinRoom(code: string, name: string): Promise<void> {
    this.assertRoom(code);
    const trimmed = this.validateName(name);
    const now = new Date().toISOString();
    const existing = this.meId ? this.participants.get(this.meId) : undefined;

    const duplicateName = [...this.participants.values()].some(
      (participant) =>
        participant.id !== existing?.id &&
        participant.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicateName) throw new BackendError("NAME_TAKEN");

    if (existing) {
      existing.name = trimmed;
      existing.lastSeenAt = now;
    } else {
      const id = this.meId ?? `u${this.participants.size + 1}`;
      this.meId = id;
      this.participants.set(id, {
        id,
        name: trimmed,
        joinedAt: now,
        lastSeenAt: now,
      });
    }
  }

  async getRoom(code: string): Promise<RoomSnapshot> {
    this.assertRoom(code);
    const serverTime = new Date().toISOString();
    const me = this.meId ? this.participants.get(this.meId) : undefined;

    if (!me) {
      return {
        joined: false,
        room: { code: this.code, name: this.name },
        serverTime,
      };
    }

    const room: RoomView = {
      id: this.roomId,
      code: this.code,
      name: this.name,
      revealed: this.revealed,
      hostId: this.hostId,
      canTakeHost: this.canTakeHost(me),
      createdAt: this.createdAt,
      deck: [...this.deck],
    };

    const participants: ParticipantView[] = [...this.participants.values()]
      .sort(
        (a, b) =>
          a.joinedAt.localeCompare(b.joinedAt) || a.name.localeCompare(b.name),
      )
      .map((participant) => ({
        id: participant.id,
        name: participant.name,
        isHost: participant.id === this.hostId,
        hasVoted: this.votes.has(participant.id),
        online: !this.isOffline(participant.lastSeenAt),
        joinedAt: participant.joinedAt,
      }));

    const votes = this.revealed
      ? Object.fromEntries(
          [...this.votes.values()].map((vote) => [
            vote.participantId,
            vote.value,
          ]),
        )
      : null;

    return {
      joined: true,
      room,
      me: {
        id: me.id,
        name: me.name,
        isHost: me.id === this.hostId,
        vote: this.votes.get(me.id)?.value ?? null,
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
    this.assertRoom(code);
    this.listeners.add(handlers.onChange);
    handlers.onStatus?.("live");

    return () => {
      this.listeners.delete(handlers.onChange);
    };
  }

  async castVote(code: string, value: string): Promise<void> {
    const me = this.assertJoined(code);
    if (this.revealed) throw new BackendError("ROOM_REVEALED");
    if (!isValueInDeck(value, this.deck)) {
      throw new BackendError("INVALID_VOTE");
    }

    const now = new Date().toISOString();
    this.votes.set(me.id, { participantId: me.id, value, updatedAt: now });
    me.lastSeenAt = now;
  }

  async clearVote(code: string): Promise<void> {
    const me = this.assertJoined(code);
    if (this.revealed) throw new BackendError("ROOM_REVEALED");

    this.votes.delete(me.id);
    const now = new Date().toISOString();
    me.lastSeenAt = now;
  }

  async revealVotes(code: string): Promise<void> {
    const me = this.assertJoined(code);
    this.assertHost(me);

    this.revealed = true;
  }

  async newRound(code: string): Promise<void> {
    const me = this.assertJoined(code);
    this.assertHost(me);

    this.votes.clear();
    this.revealed = false;
  }

  async leaveRoom(code: string): Promise<void> {
    const me = this.assertJoined(code);
    this.participants.delete(me.id);
    this.votes.delete(me.id);

    if (me.id === this.hostId) {
      const nextHost = [...this.participants.values()].sort((a, b) =>
        a.joinedAt.localeCompare(b.joinedAt),
      )[0];
      if (nextHost) this.hostId = nextHost.id;
    }
  }

  async takeHost(code: string): Promise<void> {
    const me = this.assertJoined(code);
    if (me.id === this.hostId) return;

    const host = this.participants.get(this.hostId);
    if (host && Date.now() - Date.parse(host.lastSeenAt) <= HOST_AWAY_WINDOW_MS) {
      throw new BackendError("HOST_ACTIVE");
    }

    this.hostId = me.id;
  }

  async heartbeat(code: string): Promise<void> {
    const me = this.assertJoined(code);
    const now = new Date().toISOString();
    me.lastSeenAt = now;
  }

  setMeId(id: string | null): void {
    this.meId = id;
  }

  setRevealed(revealed: boolean): void {
    this.revealed = revealed;
  }

  setDeck(deck: string[]): void {
    this.deck = [...deck];
  }

  setLastSeenAt(participantId: string, lastSeenAt: Date): void {
    const participant = this.participants.get(participantId);
    if (participant) participant.lastSeenAt = lastSeenAt.toISOString();
  }

  emit(): void {
    for (const listener of this.listeners) listener();
  }

  private assertRoom(code: string): void {
    const normalized = normalizeRoomCode(code);
    if (!isValidRoomCode(normalized)) throw new BackendError("INVALID_CODE");
    if (normalized !== this.code) throw new BackendError("ROOM_NOT_FOUND");
  }

  private assertJoined(code: string): FakeParticipant {
    this.assertRoom(code);
    const me = this.meId ? this.participants.get(this.meId) : undefined;
    if (!me) throw new BackendError("NOT_JOINED");
    return me;
  }

  private assertHost(me: FakeParticipant): void {
    if (me.id !== this.hostId) throw new BackendError("NOT_HOST");
  }

  private canTakeHost(me: FakeParticipant): boolean {
    if (me.id === this.hostId) return false;
    const host = this.participants.get(this.hostId);
    return (
      !host ||
      Date.now() - Date.parse(host.lastSeenAt) > HOST_AWAY_WINDOW_MS
    );
  }

  private isOffline(lastSeenAt: string): boolean {
    return Date.now() - Date.parse(lastSeenAt) > ONLINE_WINDOW_MS;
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
    if (trimmed.length === 0) return "Planning Poker";
    if (trimmed.length > 60) throw new BackendError("INVALID_ROOM_NAME");
    return trimmed;
  }
}

/** Creates an in-memory backend for hook and component tests. */
export function createFakeBackend(): FakeBackend {
  return new InMemoryBackend();
}
