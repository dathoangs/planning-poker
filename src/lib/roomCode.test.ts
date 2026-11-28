import { describe, expect, it } from "vitest";
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from "./roomCode";

describe("generateRoomCode", () => {
  it("returns a 6-character code from the allowed alphabet", () => {
    const code = generateRoomCode();

    expect(code).toHaveLength(ROOM_CODE_LENGTH);
    for (const character of code) {
      expect(ROOM_CODE_ALPHABET).toContain(character);
    }
  });

  it("never contains the ambiguous characters I, O, 0 or 1", () => {
    for (let index = 0; index < 1_000; index += 1) {
      const code = generateRoomCode();

      expect(code).not.toMatch(/[IO01]/);
      expect(isValidRoomCode(code)).toBe(true);
    }
  });

  it("produces varied codes", () => {
    const codes = new Set(Array.from({ length: 100 }, () => generateRoomCode()));

    expect(codes.size).toBeGreaterThan(90);
  });
});

describe("normalizeRoomCode", () => {
  it("trims, uppercases and strips separators", () => {
    expect(normalizeRoomCode(" ab-c234 ")).toBe("ABC234");
  });

  it("keeps digits and letters only", () => {
    expect(normalizeRoomCode("a b!c@2#3$4")).toBe("ABC234");
  });

  it("truncates to 6 characters", () => {
    expect(normalizeRoomCode("abcdefgh")).toBe("ABCDEF");
    expect(normalizeRoomCode("ab-cd-ef")).toBe("ABCDEF");
  });

  it("returns an empty string for input without usable characters", () => {
    expect(normalizeRoomCode("--")).toBe("");
  });
});

describe("isValidRoomCode", () => {
  it("accepts normalized valid codes", () => {
    expect(isValidRoomCode("ABC234")).toBe(true);
    expect(isValidRoomCode("ZZZZZZ")).toBe(true);
  });

  it("rejects lowercase codes", () => {
    expect(isValidRoomCode("abc234")).toBe(false);
  });

  it("rejects codes of the wrong length", () => {
    expect(isValidRoomCode("ABC23")).toBe(false);
    expect(isValidRoomCode("ABC2345")).toBe(false);
    expect(isValidRoomCode("")).toBe(false);
  });

  it("rejects forbidden characters and separators", () => {
    expect(isValidRoomCode("ABI234")).toBe(false);
    expect(isValidRoomCode("ABO234")).toBe(false);
    expect(isValidRoomCode("AB0234")).toBe(false);
    expect(isValidRoomCode("AB1234")).toBe(false);
    expect(isValidRoomCode("AB-C234")).toBe(false);
  });
});
