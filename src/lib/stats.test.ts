import { describe, expect, it } from "vitest";
import { computeStats } from "./stats";

describe("computeStats", () => {
  it("returns empty stats for no votes", () => {
    expect(computeStats({})).toEqual({
      count: 0,
      numericCount: 0,
      average: null,
      median: null,
      consensus: false,
      distribution: [],
    });
  });

  it("computes average, median and distribution for numeric votes", () => {
    const stats = computeStats({ a: "5", b: "8", c: "5" });

    expect(stats.count).toBe(3);
    expect(stats.numericCount).toBe(3);
    expect(stats.average).toBe(6);
    expect(stats.median).toBe(5);
    expect(stats.consensus).toBe(false);
    expect(stats.distribution).toEqual([
      { value: "5", count: 2 },
      { value: "8", count: 1 },
    ]);
  });

  it("excludes question marks from average and median", () => {
    const stats = computeStats({ a: "?", b: "?" });

    expect(stats.count).toBe(2);
    expect(stats.numericCount).toBe(0);
    expect(stats.average).toBeNull();
    expect(stats.median).toBeNull();
    expect(stats.consensus).toBe(true);
    expect(stats.distribution).toEqual([{ value: "?", count: 2 }]);
  });

  it("averages the two middle values for an even numeric count", () => {
    const stats = computeStats({ a: "3", b: "5" });

    expect(stats.average).toBe(4);
    expect(stats.median).toBe(4);
  });

  it("ignores ? when computing numeric stats but keeps it in the count", () => {
    const stats = computeStats({ a: "3", b: "?", c: "8", d: "5" });

    expect(stats.count).toBe(4);
    expect(stats.numericCount).toBe(3);
    expect(stats.average).toBeCloseTo(16 / 3);
    expect(stats.median).toBe(5);
    expect(stats.consensus).toBe(false);
    expect(stats.distribution).toEqual([
      { value: "3", count: 1 },
      { value: "5", count: 1 },
      { value: "8", count: 1 },
      { value: "?", count: 1 },
    ]);
  });

  it("orders the distribution by deck order", () => {
    const stats = computeStats({ a: "34", b: "0", c: "?", d: "8", e: "21" });

    expect(stats.distribution).toEqual([
      { value: "0", count: 1 },
      { value: "8", count: 1 },
      { value: "21", count: 1 },
      { value: "34", count: 1 },
      { value: "?", count: 1 },
    ]);
  });

  it("places unknown values after deck values, alphabetically", () => {
    const stats = computeStats({ a: "99", b: "5", c: "zz", d: "aa" });

    expect(stats.distribution).toEqual([
      { value: "5", count: 1 },
      { value: "99", count: 1 },
      { value: "aa", count: 1 },
      { value: "zz", count: 1 },
    ]);
  });

  it("detects consensus when every vote is identical", () => {
    const stats = computeStats({ a: "13", b: "13", c: "13" });

    expect(stats.consensus).toBe(true);
    expect(stats.average).toBe(13);
    expect(stats.median).toBe(13);
  });

  it("treats a single vote as consensus", () => {
    const stats = computeStats({ a: "8" });

    expect(stats.consensus).toBe(true);
    expect(stats.average).toBe(8);
    expect(stats.median).toBe(8);
  });

  it("orders a custom non-numeric deck and skips numeric stats", () => {
    const deck = ["XS", "S", "M", "L", "XL", "?"];
    const stats = computeStats({ a: "XL", b: "S", c: "M" }, deck);

    expect(stats.count).toBe(3);
    expect(stats.numericCount).toBe(0);
    expect(stats.average).toBeNull();
    expect(stats.median).toBeNull();
    expect(stats.consensus).toBe(false);
    expect(stats.distribution).toEqual([
      { value: "S", count: 1 },
      { value: "M", count: 1 },
      { value: "XL", count: 1 },
    ]);
  });

  it("detects consensus on a non-numeric custom deck", () => {
    const stats = computeStats({ a: "M", b: "M" }, ["XS", "S", "M", "L", "XL"]);

    expect(stats.consensus).toBe(true);
    expect(stats.numericCount).toBe(0);
    expect(stats.average).toBeNull();
    expect(stats.distribution).toEqual([{ value: "M", count: 2 }]);
  });

  it("averages only numeric cards in a mixed custom deck", () => {
    const stats = computeStats({ a: "1", b: "2", c: "?" }, ["1", "2", "?"]);

    expect(stats.numericCount).toBe(2);
    expect(stats.average).toBe(1.5);
    expect(stats.median).toBe(1.5);
    expect(stats.distribution).toEqual([
      { value: "1", count: 1 },
      { value: "2", count: 1 },
      { value: "?", count: 1 },
    ]);
  });
});
