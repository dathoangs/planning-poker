import { isBackendError, type BackendErrorCode } from "@/lib/backend/types";
import { DECK_RULES_MESSAGE } from "@/lib/deck";

const ERROR_MESSAGES: Record<BackendErrorCode, string> = {
  ROOM_NOT_FOUND: "Room not found. Check the code and try again.",
  INVALID_CODE: "Room codes are 6 characters.",
  INVALID_NAME: "Enter a name between 1 and 40 characters.",
  INVALID_ROOM_NAME: "Room name must be 60 characters or fewer.",
  INVALID_DECK: DECK_RULES_MESSAGE,
  INVALID_VOTE: "That card is not valid for this room.",
  NAME_TAKEN: "That name is already taken in this room.",
  NOT_JOINED: "Join the room to continue.",
  NOT_HOST: "Only the host can do that.",
  ROOM_REVEALED: "Votes are already revealed. Start a new round to vote again.",
  HOST_ACTIVE: "The host is still active.",
  RATE_LIMITED: "Too many rooms created. Try again later.",
  AUTH_REQUIRED: "Sign-in is required. Refresh the page and try again.",
  AUTH_DISABLED:
    "Anonymous sign-in is disabled. Enable it in Supabase Auth settings.",
  NETWORK: "Network error. Check your connection and try again.",
  UNKNOWN: "Something went wrong. Please try again.",
};

/** Maps a backend error code to English UI copy; unknown errors use `UNKNOWN`. */
export function getErrorMessage(error: unknown): string {
  return ERROR_MESSAGES[isBackendError(error) ? error.code : "UNKNOWN"];
}
