/**
 * Card decks. Every room stores its own deck; Fibonacci is the default and the
 * only deck the app uses when a room was created without an explicit choice.
 */

export const DEFAULT_DECK = [
  "0",
  "1",
  "2",
  "3",
  "5",
  "8",
  "13",
  "21",
  "34",
  "?",
] as const;

/** Backwards-compatible alias for the default deck. */
export const DECK = DEFAULT_DECK;

export type DeckValue = (typeof DEFAULT_DECK)[number];

export type DeckPresetId = "fibonacci" | "tshirt" | "powers-of-two";

export interface DeckPreset {
  id: DeckPresetId;
  name: string;
  values: readonly string[];
}

export const DECK_PRESETS: readonly DeckPreset[] = [
  {
    id: "fibonacci",
    name: "Fibonacci",
    values: DEFAULT_DECK,
  },
  {
    id: "tshirt",
    name: "T-shirt sizes",
    values: ["XS", "S", "M", "L", "XL", "?"],
  },
  {
    id: "powers-of-two",
    name: "Powers of 2",
    values: ["0", "1", "2", "4", "8", "16", "32", "64", "?"],
  },
] as const;

export const DEFAULT_DECK_PRESET_ID: DeckPresetId = "fibonacci";

export const DECK_MIN_CARDS = 2;
export const DECK_MAX_CARDS = 12;
export const DECK_VALUE_MAX_LENGTH = 6;

/** Shared copy for client-side and backend `INVALID_DECK` errors. */
export const DECK_RULES_MESSAGE =
  "Choose 2–12 unique cards of 1–6 characters each.";

const DEFAULT_DECK_VALUES: ReadonlySet<string> = new Set(DEFAULT_DECK);

/** Whether a value belongs to the default (Fibonacci) deck. */
export function isDeckValue(value: string): value is DeckValue {
  return DEFAULT_DECK_VALUES.has(value);
}

/** Whether a value belongs to a room's deck. Values are case-sensitive. */
export function isValueInDeck(value: string, deck: readonly string[]): boolean {
  return deck.includes(value);
}

/**
 * Deck constraints shared by the UI and both backends: 2–12 cards, each
 * 1–6 visible characters, trimmed, without commas, unique case-insensitively.
 */
export function isValidDeck(values: readonly string[]): boolean {
  if (
    values.length < DECK_MIN_CARDS ||
    values.length > DECK_MAX_CARDS
  ) {
    return false;
  }

  const seen = new Set<string>();
  for (const value of values) {
    if (
      value !== value.trim() ||
      value.length < 1 ||
      value.length > DECK_VALUE_MAX_LENGTH ||
      value.includes(",") ||
      /[\u0000-\u001f\u007f]/.test(value)
    ) {
      return false;
    }

    const key = value.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
  }

  return true;
}

/** Trims and validates a deck; returns `null` when it is not a valid deck. */
export function normalizeDeck(values: readonly string[]): string[] | null {
  const trimmed = values.map((value) => value.trim());
  return isValidDeck(trimmed) ? trimmed : null;
}

/**
 * Parses the comma-separated custom deck input. Empty segments (for example a
 * trailing comma) are ignored. Returns `null` when the result is not a valid
 * deck.
 */
export function parseDeckInput(input: string): string[] | null {
  return normalizeDeck(
    input
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value.length > 0),
  );
}
