"use client";

import { cn } from "@/utils/misc";

interface SegmentedProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  ariaLabel?: string;
  /** "quiet" = soft accent pill for the active option; "filled" = solid accent button */
  variant?: "quiet" | "filled";
}

export function Segmented<T extends string>({ options, value, onChange, className, ariaLabel, variant = "quiet" }: SegmentedProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn("inline-flex flex-wrap gap-2", className)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={value === o.value ? (variant === "filled" ? "btn-primary" : "btn-quiet") : "btn-secondary"}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
