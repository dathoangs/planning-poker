import { describe, expect, it } from "vitest";
import {
  getBigResult,
  getResultAnnouncement,
  getResultsSummaryLabel,
} from "./result";
import { computeStats } from "./stats";

describe("getResultsSummaryLabel", () => {
  it("reports consensus for identical numeric votes", () => {
    const stats = computeStats({ a: "5", b: "5" });

    expect(getResultsSummaryLabel(stats)).toBe("Consensus!");
    expect(getBigResult(stats)).toEqual({ value: "5", label: "Consensus!" });
  });

  it("reports no consensus for different numeric votes", () => {
    const stats = computeStats({ a: "5", b: "8" });

    expect(getResultsSummaryLabel(stats)).toBe("No consensus");
    expect(getBigResult(stats)).toEqual({ value: "6.5", label: "Average" });
  });

  it("reports no numeric votes when every vote is a question mark", () => {
    const stats = computeStats({ a: "?", b: "?" });

    expect(stats.consensus).toBe(true);
    expect(getResultsSummaryLabel(stats)).toBe("No numeric votes");
    expect(getBigResult(stats)).toEqual({
      value: "—",
      label: "No numeric votes",
    });
  });

  it("reports no numeric votes for an empty reveal", () => {
    expect(getResultsSummaryLabel(computeStats({}))).toBe("No numeric votes");
  });

  it("reports consensus for a non-numeric custom deck", () => {
    const stats = computeStats({ a: "M", b: "M" }, ["XS", "S", "M", "L", "XL"]);

    expect(getResultsSummaryLabel(stats)).toBe("Consensus!");
    expect(getBigResult(stats)).toEqual({ value: "M", label: "Consensus!" });
  });

  it("reports no consensus for mixed non-numeric votes", () => {
    const stats = computeStats({ a: "S", b: "M" }, ["XS", "S", "M", "L", "XL"]);

    expect(getResultsSummaryLabel(stats)).toBe("No consensus");
    expect(getBigResult(stats)).toEqual({
      value: "—",
      label: "No numeric votes",
    });
  });
});

describe("getResultAnnouncement", () => {
  it("announces the consensus value", () => {
    expect(getResultAnnouncement(computeStats({ a: "13", b: "13" }))).toBe(
      "Results. 13. Consensus.",
    );
  });

  it("announces the average and no consensus", () => {
    expect(getResultAnnouncement(computeStats({ a: "5", b: "8" }))).toBe(
      "Results. Average 6.5. No consensus.",
    );
  });

  it("does not claim consensus when there are no numeric votes", () => {
    expect(getResultAnnouncement(computeStats({ a: "?", b: "?" }))).toBe(
      "Results. No numeric votes.",
    );
  });

  it("announces non-numeric consensus", () => {
    expect(
      getResultAnnouncement(
        computeStats({ a: "M", b: "M" }, ["XS", "S", "M", "L", "XL"]),
      ),
    ).toBe("Results. M. Consensus.");
  });

  it("announces no consensus for mixed non-numeric votes", () => {
    expect(
      getResultAnnouncement(
        computeStats({ a: "S", b: "M" }, ["XS", "S", "M", "L", "XL"]),
      ),
    ).toBe("Results. No consensus.");
  });
});
