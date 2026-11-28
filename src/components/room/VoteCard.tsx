import { cn } from "@/lib/utils";

export interface VoteCardProps {
  value: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: (value: string) => void;
}

/** Compact 48×80 card used in the bottom deck. */
export function VoteCard({
  value,
  selected,
  disabled = false,
  onSelect,
}: VoteCardProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`Vote ${value}`}
      disabled={disabled}
      onClick={() => onSelect(value)}
      className={cn(
        "grid h-20 w-12 shrink-0 snap-center place-items-center rounded-[8px] border-2 text-lg font-semibold transition-all outline-none",
        // Custom decks may contain longer labels; keep them inside the card.
        value.length > 5
          ? "px-0.5 text-[10px] leading-none"
          : value.length > 3
            ? "px-0.5 text-sm"
            : null,
        // Reduced motion keeps the selected state but drops the lift/transition.
        "motion-reduce:translate-none motion-reduce:hover:translate-none motion-reduce:transition-none",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        selected
          ? "-translate-y-0.5 border-primary bg-primary text-primary-foreground shadow-md shadow-primary/20"
          : "border-border bg-secondary/60 text-foreground hover:-translate-y-0.5 hover:border-primary/50 hover:bg-secondary",
        disabled &&
          "cursor-not-allowed opacity-60 hover:translate-y-0 hover:border-border hover:bg-secondary/60",
      )}
    >
      {value}
    </button>
  );
}
