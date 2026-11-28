export type SeatEdge = "top" | "right" | "bottom" | "left";

export interface SeatSlot {
  /** 0-based clockwise order around the table. */
  index: number;
  /** Position within the edge, 0-based, in the clockwise walk direction. */
  edgeIndex: number;
  edge: SeatEdge;
  /** Seat-card center X relative to the table center, in px. */
  x: number;
  /** Seat-card center Y relative to the table center, in px. */
  y: number;
}

export interface SeatLayoutOptions {
  seatWidth?: number; // default 48
  seatHeight?: number; // default 80
  nameHeight?: number; // default 24
  seatGap?: number; // default 24
  tableGap?: number; // default 12
  aspectRatio?: number; // default 2.6
  baseWidth?: number; // default 360
  baseHeight?: number; // default 140
  maxWidth?: number; // default 900
  maxHeight?: number; // default 520
}

export interface SeatLayout {
  tableWidth: number;
  tableHeight: number;
  seats: SeatSlot[];
  /** 1 at nominal size; < 1 when the required table exceeds max bounds. */
  scale: number;
}

type ResolvedOptions = Required<SeatLayoutOptions>;

const DEFAULT_OPTIONS: ResolvedOptions = {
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

interface EdgeCounts {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

function resolveOptions(options?: SeatLayoutOptions): ResolvedOptions {
  return {
    seatWidth: options?.seatWidth ?? DEFAULT_OPTIONS.seatWidth,
    seatHeight: options?.seatHeight ?? DEFAULT_OPTIONS.seatHeight,
    nameHeight: options?.nameHeight ?? DEFAULT_OPTIONS.nameHeight,
    seatGap: options?.seatGap ?? DEFAULT_OPTIONS.seatGap,
    tableGap: options?.tableGap ?? DEFAULT_OPTIONS.tableGap,
    aspectRatio: options?.aspectRatio ?? DEFAULT_OPTIONS.aspectRatio,
    baseWidth: options?.baseWidth ?? DEFAULT_OPTIONS.baseWidth,
    baseHeight: options?.baseHeight ?? DEFAULT_OPTIONS.baseHeight,
    maxWidth: options?.maxWidth ?? DEFAULT_OPTIONS.maxWidth,
    maxHeight: options?.maxHeight ?? DEFAULT_OPTIONS.maxHeight,
  };
}

/**
 * Splits the seats across the four edges in proportion to the usable edge
 * lengths of the base table. Sides are only used in symmetric pairs, so an odd
 * seat always lands on a long edge. All inputs are the resolved base geometry;
 * growing the table must not reshuffle the assignment.
 */
function computeEdgeCounts(seatCount: number, options: ResolvedOptions): EdgeCounts {
  if (seatCount === 0) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }

  // Rounded corners consume half a card width at each end of the side edge,
  // plus one table gap; the long edges use the full width. That weighting keeps
  // top/bottom dominant at small counts while side seats appear as the ring
  // grows.
  const longWeight = Math.max(0, options.baseWidth);
  const sideWeight = Math.max(
    0,
    options.baseHeight - options.seatWidth - options.tableGap,
  );
  const totalWeight = 2 * (longWeight + sideWeight);

  let long = 0;
  let side = 0;

  if (totalWeight > 0) {
    long = Math.max(0, Math.round((seatCount * longWeight) / totalWeight));
    side = Math.max(0, Math.round((seatCount * sideWeight) / totalWeight));
  }

  let top = long;
  let bottom = long;
  let assigned = 2 * long + 2 * side;

  while (assigned > seatCount) {
    if (assigned - seatCount >= 2 && side > 0) {
      side -= 1;
      assigned -= 2;
    } else if (top > 0 || bottom > 0) {
      if (top >= bottom && top > 0) top -= 1;
      else bottom -= 1;
      assigned -= 1;
    } else if (side > 0) {
      side -= 1;
      assigned -= 2;
    } else {
      break;
    }
  }

  while (assigned < seatCount) {
    if (top === bottom) {
      if (top === 0) bottom += 1;
      else top += 1;
    } else if (top < bottom) {
      top += 1;
    } else {
      bottom += 1;
    }
    assigned += 1;
  }

  return { top, right: side, bottom, left: side };
}

interface TableSize {
  width: number;
  height: number;
}

/**
 * Grows the table from the base size until every seat fits its edge with at
 * least one seatGap of clearance at each end (so adjacent cards and the table
 * corners never collide). Width is resolved before height, and both are kept
 * close to the preferred aspect ratio while growing.
 */
function computeTableSize(counts: EdgeCounts, options: ResolvedOptions): TableSize {
  const longCount = Math.max(counts.top, counts.bottom);
  const sideCount = Math.max(counts.left, counts.right);
  const boxHeight = options.seatHeight + options.nameHeight;

  const longSpan =
    longCount > 0
      ? longCount * options.seatWidth + (longCount - 1) * options.seatGap
      : 0;
  const sideSpan =
    sideCount > 0 ? sideCount * boxHeight + (sideCount - 1) * options.seatGap : 0;

  let width = Math.max(options.baseWidth, longSpan + 2 * options.seatGap);
  let height = Math.max(options.baseHeight, sideSpan + 2 * options.seatGap);

  if (width > options.baseWidth || height > options.baseHeight) {
    width = Math.max(width, height * options.aspectRatio);
    height = Math.max(height, width / options.aspectRatio);
  }

  return { width, height };
}

function buildSeats(counts: EdgeCounts, options: ResolvedOptions, table: TableSize): SeatSlot[] {
  const boxHeight = options.seatHeight + options.nameHeight;
  const longPitch = options.seatWidth + options.seatGap;
  const sidePitch = boxHeight + options.seatGap;
  const longOffset = table.height / 2 + options.tableGap + boxHeight / 2;
  const sideOffset = table.width / 2 + options.tableGap + options.seatWidth / 2;

  const seats: SeatSlot[] = [];
  let index = 0;

  const push = (edge: SeatEdge, edgeIndex: number, x: number, y: number): void => {
    seats.push({ index, edgeIndex, edge, x, y });
    index += 1;
  };

  // Clockwise from the top-left: top left→right, right top→bottom,
  // bottom right→left, left bottom→top.
  for (let i = 0; i < counts.top; i += 1) {
    push("top", i, (i - (counts.top - 1) / 2) * longPitch, -longOffset);
  }

  for (let i = 0; i < counts.right; i += 1) {
    push("right", i, sideOffset, (i - (counts.right - 1) / 2) * sidePitch);
  }

  for (let i = 0; i < counts.bottom; i += 1) {
    push(
      "bottom",
      i,
      ((counts.bottom - 1) / 2 - i) * longPitch,
      longOffset,
    );
  }

  for (let i = 0; i < counts.left; i += 1) {
    push(
      "left",
      i,
      -sideOffset,
      ((counts.left - 1) / 2 - i) * sidePitch,
    );
  }

  return seats;
}

export function computeSeatLayout(
  seatCount: number,
  options?: SeatLayoutOptions,
): SeatLayout {
  const resolved = resolveOptions(options);
  const count = Number.isFinite(seatCount) ? Math.max(0, Math.floor(seatCount)) : 0;

  const counts = computeEdgeCounts(count, resolved);
  const table = computeTableSize(counts, resolved);
  const seats = buildSeats(counts, resolved, table);

  const exceedsBounds =
    table.width > resolved.maxWidth || table.height > resolved.maxHeight;
  const scale = exceedsBounds
    ? Math.min(
        resolved.maxWidth / table.width,
        resolved.maxHeight / table.height,
        1,
      )
    : 1;

  return {
    tableWidth: table.width,
    tableHeight: table.height,
    seats,
    scale,
  };
}
