export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Generates a 6-character room code using a cryptographically secure RNG.
 * The alphabet has 32 characters, so `value % 32` maps without modulo bias.
 */
export function generateRoomCode(): string {
  const randomValues = new Uint32Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(randomValues);

  let code = "";
  for (const value of randomValues) {
    code += ROOM_CODE_ALPHABET[value % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

/** Trims, uppercases, strips anything outside `A-Z0-9`, and truncates to 6. */
export function normalizeRoomCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, ROOM_CODE_LENGTH);
}

/** Validates an already-normalized code: 6 characters, no `I`, `O`, `0`, `1`. */
export function isValidRoomCode(input: string): boolean {
  return /^[A-HJ-NP-Z2-9]{6}$/.test(input);
}
