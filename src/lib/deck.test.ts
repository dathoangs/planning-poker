import { describe, expect, it } from "vitest";
import {
  DECK,
  DECK_PRESETS,
  DEFAULT_DECK,
  isDeckValue,
  isValueInDeck,
  isValidDeck,
  normalizeDeck,
  parseDeckInput,
} from "./deck";

describe("DECK", () => {
  it("contains exactly the 10 Fibonacci planning values", () => {
    expect(DECK).toHaveLength(10);
    expect([...DECK]).toEqual(["0", "1", "2", "3", "5", "8", "13", "21", "34", "?"]);
  });

  it("is the default deck", () => {
    expect([...DEFAULT_DECK]).toEqual([...DECK]);
  });
});

describe("isDeckValue", () => {
  it("accepts every deck value", () => {
    for (const value of DECK) {
      expect(isDeckValue(value)).toBe(true);
    }
  });

  it("rejects values outside the deck", () => {
    expect(isDeckValue("4")).toBe(false);
    expect(isDeckValue("10")).toBe(false);
    expect(isDeckValue("100")).toBe(false);
    expect(isDeckValue(" 5")).toBe(false);
    expect(isDeckValue("")).toBe(false);
    expect(isDeckValue("x")).toBe(false);
  });
});

describe("DECK_PRESETS", () => {
  it("starts with Fibonacci and includes T-shirt and powers of two", () => {
    expect(DECK_PRESETS.map((preset) => preset.id)).toEqual([
      "fibonacci",
      "tshirt",
      "powers-of-two",
    ]);
    expect([...DECK_PRESETS[0]!.values]).toEqual([...DEFAULT_DECK]);
    expect([...DECK_PRESETS[1]!.values]).toEqual(["XS", "S", "M", "L", "XL", "?"]);
    expect([...DECK_PRESETS[2]!.values]).toEqual([
      "0",
      "1",
      "2",
      "4",
      "8",
      "16",
      "32",
      "64",
      "?",
    ]);
  });
});

describe("isValidDeck", () => {
  it("accepts the presets and custom numeric or label decks", () => {
    for (const preset of DECK_PRESETS) {
      expect(isValidDeck(preset.values)).toBe(true);
    }
    expect(isValidDeck(["XS", "S", "M", "L", "XL"])).toBe(true);
    expect(isValidDeck(["1", "2", "3", "?"])).toBe(true);
  });

  it("requires between 2 and 12 cards", () => {
    expect(isValidDeck(["5"])).toBe(false);
    expect(isValidDeck([])).toBe(false);
    expect(isValidDeck(Array.from({ length: 13 }, (_, i) => `${i}`))).toBe(
      false,
    );
    expect(isValidDeck(Array.from({ length: 12 }, (_, i) => `${i}`))).toBe(
      true,
    );
  });

  it("rejects empty, long, padded, and comma-containing values", () => {
    expect(isValidDeck(["", "5"])).toBe(false);
    expect(isValidDeck(["1234567", "5"])).toBe(false);
    expect(isValidDeck([" 5", "8"])).toBe(false);
    expect(isValidDeck(["5 ", "8"])).toBe(false);
    expect(isValidDeck(["1,5", "8"])).toBe(false);
  });

  it("rejects duplicate values case-insensitively", () => {
    expect(isValidDeck(["S", "s"])).toBe(false);
    expect(isValidDeck(["5", "8", "5"])).toBe(false);
  });
});

describe("normalizeDeck", () => {
  it("trims valid values", () => {
    expect(normalizeDeck([" XS", "S ", " M"])).toEqual(["XS", "S", "M"]);
  });

  it("returns null for an invalid deck", () => {
    expect(normalizeDeck(["5"])).toBeNull();
    expect(normalizeDeck(["5", "5"])).toBeNull();
  });
});

describe("parseDeckInput", () => {
  it("parses a comma-separated custom deck", () => {
    expect(parseDeckInput("0, 1, 2, 3, 5, 8")).toEqual([
      "0",
      "1",
      "2",
      "3",
      "5",
      "8",
    ]);
  });

  it("ignores empty segments such as a trailing comma", () => {
    expect(parseDeckInput("XS, S, M, L, XL,")).toEqual([
      "XS",
      "S",
      "M",
      "L",
      "XL",
    ]);
  });

  it("rejects a single card or an empty input", () => {
    expect(parseDeckInput("5")).toBeNull();
    expect(parseDeckInput("")).toBeNull();
    expect(parseDeckInput(" , ")).toBeNull();
  });

  it("rejects duplicates", () => {
    expect(parseDeckInput("S, s, M")).toBeNull();
  });
});

describe("isValueInDeck", () => {
  it("checks the room deck case-sensitively", () => {
    const deck = ["XS", "S", "M", "L", "XL", "?"];

    expect(isValueInDeck("M", deck)).toBe(true);
    expect(isValueInDeck("?", deck)).toBe(true);
    expect(isValueInDeck("m", deck)).toBe(false);
    expect(isValueInDeck("5", deck)).toBe(false);
  });
});
