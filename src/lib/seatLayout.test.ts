import { describe, expect, it } from "vitest";
import type { SeatEdge, SeatLayout, SeatLayoutOptions, SeatSlot } from "./seatLayout";
import { computeSeatLayout } from "./seatLayout";

const EPS = 1e-9;

const BASE_OPTIONS: Required<SeatLayoutOptions> = {
  seatWidth: 48,
  seatHeight: 80,
  nameHeight: 24,
  seatGap: 24,
  tableGap: 12,
  aspectRatio: 2.6,
  baseWidth: 360,
  baseHeight: 140,
  maxWidth: 900,
  maxHeight: 520,
};

function countEdges(layout: SeatLayout): Record<SeatEdge, number> {
  const counts: Record<SeatEdge, number> = {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  };

  for (const seat of layout.seats) {
    counts[seat.edge] += 1;
  }

  return counts;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function seatBox(seat: SeatSlot): Box {
  const halfWidth = BASE_OPTIONS.seatWidth / 2;
  const halfHeight = (BASE_OPTIONS.seatHeight + BASE_OPTIONS.nameHeight) / 2;

  return {
    left: seat.x - halfWidth,
    right: seat.x + halfWidth,
    top: seat.y - halfHeight,
    bottom: seat.y + halfHeight,
  };
}

function tableBox(layout: SeatLayout): Box {
  return {
    left: -layout.tableWidth / 2,
    right: layout.tableWidth / 2,
    top: -layout.tableHeight / 2,
    bottom: layout.tableHeight / 2,
  };
}

function overlaps(a: Box, b: Box): boolean {
  return (
    a.left < b.right - EPS &&
    a.right > b.left + EPS &&
    a.top < b.bottom - EPS &&
    a.bottom > b.top + EPS
  );
}

function seatGapList(layout: SeatLayout): number[] {
  const gaps: number[] = [];

  for (const edge of ["top", "right", "bottom", "left"] as const) {
    const seats = layout.seats.filter((seat) => seat.edge === edge);
    const extent =
      edge === "top" || edge === "bottom"
        ? BASE_OPTIONS.seatWidth
        : BASE_OPTIONS.seatHeight + BASE_OPTIONS.nameHeight;
    const positions = seats
      .map((seat) => (edge === "top" || edge === "bottom" ? seat.x : seat.y))
      .sort((a, b) => a - b);

    for (let i = 1; i < positions.length; i += 1) {
      gaps.push(positions[i]! - positions[i - 1]! - extent);
    }
  }

  return gaps;
}

describe("computeSeatLayout", () => {
  describe("distribution", () => {
    it("returns an empty base table for zero seats", () => {
      const layout = computeSeatLayout(0);

      expect(layout.seats).toEqual([]);
      expect(layout.tableWidth).toBe(360);
      expect(layout.tableHeight).toBe(140);
      expect(layout.scale).toBe(1);
    });

    it("places one seat at the bottom center", () => {
      const layout = computeSeatLayout(1);

      expect(layout.seats).toHaveLength(1);
      expect(layout.seats[0]).toMatchObject({ index: 0, edgeIndex: 0, edge: "bottom" });
      expect(layout.seats[0]!.x).toBeCloseTo(0, 10);
      expect(layout.seats[0]!.y).toBeGreaterThan(layout.tableHeight / 2);
    });

    it("splits two seats between the top and bottom", () => {
      const layout = computeSeatLayout(2);
      const edges = countEdges(layout);

      expect(layout.seats).toHaveLength(2);
      expect(edges).toEqual({ top: 1, right: 0, bottom: 1, left: 0 });
      expect(layout.seats[0]!.x).toBeCloseTo(0, 10);
      expect(layout.seats[1]!.x).toBeCloseTo(0, 10);
    });

    it("uses only the long edges for four seats", () => {
      const layout = computeSeatLayout(4);

      expect(countEdges(layout)).toEqual({ top: 2, right: 0, bottom: 2, left: 0 });
    });

    it("keeps five seats on the long edges with a one-seat difference", () => {
      const counts = countEdges(computeSeatLayout(5));

      expect(counts.right).toBe(0);
      expect(counts.left).toBe(0);
      expect(counts.top + counts.bottom).toBe(5);
      expect(Math.abs(counts.top - counts.bottom)).toBe(1);
    });

    it("uses one seat on each side for six seats", () => {
      const layout = computeSeatLayout(6);

      expect(countEdges(layout)).toEqual({ top: 2, right: 1, bottom: 2, left: 1 });
      expect(layout.seats.map((seat) => seat.edge)).toEqual([
        "top",
        "top",
        "right",
        "bottom",
        "bottom",
        "left",
      ]);
    });

    it("uses one seat on each side for eight seats", () => {
      const layout = computeSeatLayout(8);

      expect(countEdges(layout)).toEqual({ top: 3, right: 1, bottom: 3, left: 1 });
      expect(layout.seats.map((seat) => seat.edge)).toEqual([
        "top",
        "top",
        "top",
        "right",
        "bottom",
        "bottom",
        "bottom",
        "left",
      ]);
    });

    it("keeps ten seats on a grown ring with symmetric sides", () => {
      const layout = computeSeatLayout(10);
      const counts = countEdges(layout);

      expect(layout.seats).toHaveLength(10);
      expect(counts.left).toBe(counts.right);
      expect(counts.left).toBeGreaterThanOrEqual(1);
      expect(counts.left).toBeLessThanOrEqual(2);
      expect(counts.top).toBeGreaterThanOrEqual(3);
      expect(counts.top).toBeLessThanOrEqual(4);
      expect(counts.bottom).toBeGreaterThanOrEqual(3);
      expect(counts.bottom).toBeLessThanOrEqual(4);
      expect(counts.top + counts.bottom + counts.left + counts.right).toBe(10);
      expect(layout.tableWidth).toBeGreaterThan(360);
      expect(layout.tableHeight).toBeGreaterThan(140);
    });

    it("matches the expected edge counts for 2, 4, 6 and 8 seats", () => {
      const expected: Array<[number, Record<SeatEdge, number>]> = [
        [2, { top: 1, right: 0, bottom: 1, left: 0 }],
        [4, { top: 2, right: 0, bottom: 2, left: 0 }],
        [6, { top: 2, right: 1, bottom: 2, left: 1 }],
        [8, { top: 3, right: 1, bottom: 3, left: 1 }],
      ];

      for (const [seatCount, counts] of expected) {
        expect(countEdges(computeSeatLayout(seatCount))).toEqual(counts);
      }
    });

    it("puts odd remainders on the long edges, never on a single side", () => {
      for (const seatCount of [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21]) {
        const counts = countEdges(computeSeatLayout(seatCount));

        expect(counts.left).toBe(counts.right);
        expect(Math.abs(counts.top - counts.bottom)).toBe(1);
      }
    });
  });

  describe("geometry", () => {
    it("numbers seats clockwise from 0 with contiguous edge indices", () => {
      for (let seatCount = 0; seatCount <= 20; seatCount += 1) {
        const layout = computeSeatLayout(seatCount);
        expect(layout.seats.map((seat) => seat.index)).toEqual(
          Array.from({ length: seatCount }, (_, index) => index),
        );

        for (const edge of ["top", "right", "bottom", "left"] as const) {
          const edgeIndexes = layout.seats
            .filter((seat) => seat.edge === edge)
            .map((seat) => seat.edgeIndex)
            .sort((a, b) => a - b);
          const count = edgeIndexes.length;

          expect(edgeIndexes).toEqual(
            Array.from({ length: count }, (_, index) => index),
          );
        }
      }
    });

    it("orders every seat clockwise around the table", () => {
      for (const seatCount of [2, 4, 6, 8, 10, 17, 20]) {
        const layout = computeSeatLayout(seatCount);
        let previousAngle = Number.NEGATIVE_INFINITY;

        for (const seat of layout.seats) {
          let angle = Math.atan2(seat.y, seat.x);
          while (angle <= previousAngle) angle += Math.PI * 2;

          expect(angle).toBeGreaterThan(previousAngle);
          if (Number.isFinite(previousAngle)) {
            expect(angle - previousAngle).toBeLessThanOrEqual(Math.PI + EPS);
          }
          previousAngle = angle;
        }
      }
    });

    it("keeps every seat center outside the table and clears the table edge", () => {
      for (let seatCount = 0; seatCount <= 20; seatCount += 1) {
        const layout = computeSeatLayout(seatCount);
        const boxHeight = BASE_OPTIONS.seatHeight + BASE_OPTIONS.nameHeight;

        for (const seat of layout.seats) {
          switch (seat.edge) {
            case "top":
              expect(seat.y).toBeLessThan(-layout.tableHeight / 2);
              expect(
                -layout.tableHeight / 2 - (seat.y + boxHeight / 2),
              ).toBeGreaterThanOrEqual(BASE_OPTIONS.tableGap - EPS);
              break;
            case "bottom":
              expect(seat.y).toBeGreaterThan(layout.tableHeight / 2);
              expect(
                seat.y - boxHeight / 2 - layout.tableHeight / 2,
              ).toBeGreaterThanOrEqual(BASE_OPTIONS.tableGap - EPS);
              break;
            case "left":
              expect(seat.x).toBeLessThan(-layout.tableWidth / 2);
              expect(
                -layout.tableWidth / 2 - (seat.x + BASE_OPTIONS.seatWidth / 2),
              ).toBeGreaterThanOrEqual(BASE_OPTIONS.tableGap - EPS);
              break;
            case "right":
              expect(seat.x).toBeGreaterThan(layout.tableWidth / 2);
              expect(
                seat.x - BASE_OPTIONS.seatWidth / 2 - layout.tableWidth / 2,
              ).toBeGreaterThanOrEqual(BASE_OPTIONS.tableGap - EPS);
              break;
          }
        }
      }
    });

    it("does not overlap the table or another seat card", () => {
      for (let seatCount = 0; seatCount <= 20; seatCount += 1) {
        const layout = computeSeatLayout(seatCount);
        const table = tableBox(layout);

        for (const seat of layout.seats) {
          expect(overlaps(seatBox(seat), table)).toBe(false);
        }

        for (let i = 0; i < layout.seats.length; i += 1) {
          for (let j = i + 1; j < layout.seats.length; j += 1) {
            expect(overlaps(seatBox(layout.seats[i]!), seatBox(layout.seats[j]!))).toBe(
              false,
            );
          }
        }
      }
    });

    it("keeps at least seatGap between neighbors on the same edge", () => {
      for (const seatGap of [24, 40, 72]) {
        for (let seatCount = 0; seatCount <= 20; seatCount += 1) {
          const layout = computeSeatLayout(seatCount, { seatGap });

          for (const gap of seatGapList(layout)) {
            expect(gap).toBeGreaterThanOrEqual(seatGap - EPS);
          }
        }
      }
    });

    it("mirrors the left and right edges", () => {
      for (const seatCount of [6, 8, 10, 12, 17, 20]) {
        const layout = computeSeatLayout(seatCount);
        const left = layout.seats.filter((seat) => seat.edge === "left");
        const right = layout.seats.filter((seat) => seat.edge === "right");

        expect(left).toHaveLength(right.length);

        for (const leftSeat of left) {
          const mirror = right.find(
            (rightSeat) =>
              Math.abs(rightSeat.x + leftSeat.x) <= EPS &&
              Math.abs(rightSeat.y - leftSeat.y) <= EPS,
          );
          expect(mirror).toBeDefined();
        }
      }
    });
  });

  describe("growth and scale", () => {
    it("never shrinks the table as seats are added", () => {
      let previousWidth = 0;
      let previousHeight = 0;

      for (let seatCount = 0; seatCount <= 30; seatCount += 1) {
        const layout = computeSeatLayout(seatCount);

        expect(layout.tableWidth).toBeGreaterThanOrEqual(previousWidth - EPS);
        expect(layout.tableHeight).toBeGreaterThanOrEqual(previousHeight - EPS);

        previousWidth = layout.tableWidth;
        previousHeight = layout.tableHeight;
      }
    });

    it("keeps a fitting table inside the max bounds with scale 1", () => {
      const layout = computeSeatLayout(17);

      expect(layout.scale).toBe(1);
      expect(layout.tableWidth).toBeLessThanOrEqual(BASE_OPTIONS.maxWidth);
      expect(layout.tableHeight).toBeLessThanOrEqual(BASE_OPTIONS.maxHeight);
    });

    it("scales down only when the nominal table exceeds the max bounds", () => {
      const layout = computeSeatLayout(60);

      expect(layout.tableWidth).toBeGreaterThan(BASE_OPTIONS.maxWidth);
      expect(layout.tableHeight).toBeGreaterThan(BASE_OPTIONS.maxHeight);
      expect(layout.scale).toBeLessThan(1);
      expect(layout.scale).toBeCloseTo(
        Math.min(
          BASE_OPTIONS.maxWidth / layout.tableWidth,
          BASE_OPTIONS.maxHeight / layout.tableHeight,
          1,
        ),
        10,
      );

      // Scaling is applied by the consumer; positions stay in nominal space.
      const rightmost = Math.max(...layout.seats.map((seat) => seat.x));
      expect(rightmost).toBeGreaterThan(BASE_OPTIONS.maxWidth / 2);
    });

    it("clamps with the tighter of the two axes", () => {
      const layout = computeSeatLayout(8, { maxWidth: 300, maxHeight: 1000 });

      expect(layout.tableWidth).toBeCloseTo(395.2, 6);
      expect(layout.scale).toBeCloseTo(300 / 395.2, 10);
    });

    it("respects a larger seat gap by growing the table", () => {
      const base = computeSeatLayout(8);
      const wide = computeSeatLayout(8, { seatGap: 72 });

      expect(wide.tableWidth * wide.tableHeight).toBeGreaterThan(
        base.tableWidth * base.tableHeight,
      );
      expect(wide.tableWidth).toBeGreaterThanOrEqual(base.tableWidth);
      expect(wide.tableHeight).toBeGreaterThanOrEqual(base.tableHeight);
    });

    it("uses custom base dimensions and the preferred aspect ratio", () => {
      const empty = computeSeatLayout(0, { baseWidth: 500, baseHeight: 200 });
      expect(empty.tableWidth).toBe(500);
      expect(empty.tableHeight).toBe(200);

      const wide = computeSeatLayout(6, { aspectRatio: 3 });
      expect(wide.tableWidth / wide.tableHeight).toBeCloseTo(3, 10);
      expect(wide.tableWidth).toBeGreaterThan(360);
    });

    it("offsets seats further from the table with a larger table gap", () => {
      const near = computeSeatLayout(2);
      const far = computeSeatLayout(2, { tableGap: 40 });
      const nearTop = near.seats.find((seat) => seat.edge === "top")!;
      const farTop = far.seats.find((seat) => seat.edge === "top")!;

      expect(Math.abs(farTop.y)).toBeGreaterThan(Math.abs(nearTop.y));
      expect(far.tableWidth).toBe(near.tableWidth);
      expect(far.tableHeight).toBe(near.tableHeight);
    });
  });

  describe("purity and options", () => {
    it("is deterministic", () => {
      expect(computeSeatLayout(8)).toEqual(computeSeatLayout(8));
      expect(computeSeatLayout(10, { seatGap: 30 })).toEqual(
        computeSeatLayout(10, { seatGap: 30 }),
      );
    });

    it("does not mutate its options object", () => {
      const options: SeatLayoutOptions = Object.freeze({
        seatWidth: 52,
        seatHeight: 84,
        nameHeight: 28,
        seatGap: 30,
        tableGap: 14,
        aspectRatio: 2.4,
        baseWidth: 400,
        baseHeight: 160,
        maxWidth: 960,
        maxHeight: 560,
      });
      const snapshot = { ...options };

      computeSeatLayout(9, options);

      expect(options).toEqual(snapshot);
    });
  });
});
