import { DEFAULT_DECK } from "./deck";

export interface VoteStats {
  count: number;
  numericCount: number;
  average: number | null;
  median: number | null;
  consensus: boolean;
  distribution: Array<{ value: string; count: number }>;
}

const NUMERIC_VALUE = /^-?(?:\d+|\d*\.\d+)$/;

/** Parses plain decimal card values; non-numeric cards (`?`, `M`, `XL`, …) return `null`. */
function parseNumericValue(value: string): number | null {
  if (!NUMERIC_VALUE.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function compareDistributionValues(
  a: string,
  b: string,
  deckIndex: ReadonlyMap<string, number>,
): number {
  const indexA = deckIndex.get(a);
  const indexB = deckIndex.get(b);

  if (indexA !== undefined && indexB !== undefined) return indexA - indexB;
  if (indexA !== undefined) return -1;
  if (indexB !== undefined) return 1;
  return a.localeCompare(b);
}

/**
 * Computes the round summary. Distribution order follows `deck`; numeric
 * averages and medians use only values that parse as plain decimals, so custom
 * non-numeric decks (for example T-shirt sizes) still support consensus.
 */
export function computeStats(
  votes: Record<string, string>,
  deck: readonly string[] = DEFAULT_DECK,
): VoteStats {
  const values = Object.values(votes);
  const numericValues = values
    .map(parseNumericValue)
    .filter((value): value is number => value !== null);

  const count = values.length;
  const numericCount = numericValues.length;

  let average: number | null = null;
  let median: number | null = null;

  if (numericCount > 0) {
    const sum = numericValues.reduce((total, value) => total + value, 0);
    average = sum / numericCount;

    const sorted = [...numericValues].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 0) {
      median = (sorted[middle - 1]! + sorted[middle]!) / 2;
    } else {
      median = sorted[middle]!;
    }
  }

  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  const deckIndex = new Map(deck.map((value, index) => [value, index]));
  const distribution = [...counts.entries()]
    .sort(([a], [b]) => compareDistributionValues(a, b, deckIndex))
    .map(([value, count]) => ({ value, count }));

  return {
    count,
    numericCount,
    average,
    median,
    consensus: count > 0 && counts.size === 1,
    distribution,
  };
}
