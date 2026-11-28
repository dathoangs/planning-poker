export type BackendMode = "supabase" | "local";

export type RealtimeStatus = "connecting" | "live" | "reconnecting" | "offline";

export interface RoomPreview {
  code: string;
  name: string;
}

export interface RoomView extends RoomPreview {
  id: string;
  revealed: boolean;
  hostId: string;
  canTakeHost: boolean;
  createdAt: string;
  /** Cards offered in this room; fixed when the room is created. */
  deck: string[];
}

export interface CreateRoomInput {
  hostName: string;
  roomName?: string;
  /** Omit to use the default Fibonacci deck. */
  deck?: string[];
}

export interface ParticipantView {
  id: string;
  name: string;
  isHost: boolean;
  hasVoted: boolean;
  online: boolean;
  joinedAt: string;
}

export type RoomSnapshot =
  | {
      joined: false;
      room: RoomPreview;
      serverTime: string;
    }
  | {
      joined: true;
      room: RoomView;
      me: {
        id: string;
        name: string;
        isHost: boolean;
        vote: string | null;
      };
      participants: ParticipantView[];
      votes: Record<string, string> | null;
      serverTime: string;
    };

export interface Backend {
  readonly mode: BackendMode;

  createRoom(input: CreateRoomInput): Promise<{ code: string }>;
  joinRoom(code: string, name: string): Promise<void>;
  getRoom(code: string): Promise<RoomSnapshot>;

  subscribe(
    code: string,
    handlers: {
      onChange: () => void;
      onStatus?: (status: RealtimeStatus) => void;
    },
  ): () => void;

  castVote(code: string, value: string): Promise<void>;
  clearVote(code: string): Promise<void>;
  revealVotes(code: string): Promise<void>;
  newRound(code: string): Promise<void>;
  leaveRoom(code: string): Promise<void>;
  takeHost(code: string): Promise<void>;
  heartbeat(code: string): Promise<void>;
}

export const BACKEND_ERROR_CODES = [
  "ROOM_NOT_FOUND",
  "INVALID_CODE",
  "INVALID_NAME",
  "INVALID_ROOM_NAME",
  "INVALID_DECK",
  "INVALID_VOTE",
  "NAME_TAKEN",
  "NOT_JOINED",
  "NOT_HOST",
  "ROOM_REVEALED",
  "HOST_ACTIVE",
  "RATE_LIMITED",
  "AUTH_REQUIRED",
  "AUTH_DISABLED",
  "NETWORK",
  "UNKNOWN",
] as const;

export type BackendErrorCode = (typeof BACKEND_ERROR_CODES)[number];

export class BackendError extends Error {
  readonly code: BackendErrorCode;

  constructor(code: BackendErrorCode, message?: string) {
    super(message ?? code);
    this.name = "BackendError";
    this.code = code;
  }
}

export function isBackendError(error: unknown): error is BackendError {
  return error instanceof BackendError;
}
