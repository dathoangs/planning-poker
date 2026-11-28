import type { VoteStats } from "./stats";

export interface BigResult {
  /** Large value on the center table. */
  value: string;
  /** Caption under the value. */
  label: "Consensus!" | "Average" | "No numeric votes";
}

export type ResultsSummaryLabel =
  | "Consensus!"
  | "No consensus"
  | "No numeric votes";

/** A round made only of question marks has no estimate to agree on. */
function isUnknownConsensus(stats: VoteStats): boolean {
  return stats.consensus && stats.distribution[0]?.value === "?";
}

/**
 * Short label for the results bar. A round with only `?` votes has nothing to
 * build consensus on, so it is reported as "No numeric votes" (matching the
 * big result) rather than "Consensus!". Non-numeric decks (for example
 * T-shirt sizes) still report consensus on their labels.
 */
export function getResultsSummaryLabel(stats: VoteStats): ResultsSummaryLabel {
  if (stats.count === 0) return "No numeric votes";
  if (stats.consensus) {
    return isUnknownConsensus(stats) ? "No numeric votes" : "Consensus!";
  }
  return "No consensus";
}

/** Screen-reader announcement for a revealed round. */
export function getResultAnnouncement(stats: VoteStats): string {
  if (stats.count === 0) return "Results. No numeric votes.";

  const result = getBigResult(stats);

  if (stats.consensus) {
    return isUnknownConsensus(stats)
      ? "Results. No numeric votes."
      : `Results. ${result.value}. Consensus.`;
  }

  if (stats.average === null) return "Results. No consensus.";
  return `Results. Average ${result.value}. No consensus.`;
}

/** Formats the average for results copy; an em dash when there is none. */
export function formatAverage(average: number | null): string {
  return average === null ? "—" : average.toFixed(1);
}

/**
 * The big result shown on the table after reveal: the shared value when
 * everyone agrees (including non-numeric decks), otherwise the average with
 * one decimal.
 */
export function getBigResult(stats: VoteStats): BigResult {
  if (stats.consensus) {
    const value = stats.distribution[0]?.value;
    if (value !== undefined && value !== "?") {
      return { value, label: "Consensus!" };
    }
    return { value: "—", label: "No numeric votes" };
  }

  if (stats.average === null) {
    return { value: "—", label: "No numeric votes" };
  }

  return { value: formatAverage(stats.average), label: "Average" };
}
