import type { ReactNode } from "react";

export type StampTone = "red" | "ink" | "faded";

interface StampProps {
  children: ReactNode;
  tone?: StampTone;
  size?: "sm" | "md";
  tilt?: "left" | "right" | "none";
  className?: string;
  title?: string;
}

// Shared rubber-stamp skeleton: ink-boxed uppercase label, colour comes from
// the tone so the inset shadow (currentColor) matches the text.
const STAMP_BASE =
  "inline-flex items-center justify-center gap-1 border-2 border-current align-middle font-body font-bold uppercase whitespace-nowrap";

const TONE_CLASSES: Record<StampTone, string> = {
  red: "text-stamp",
  ink: "text-ink",
  faded: "text-faded",
};

// Size carries padding, type scale and the matching double inset border.
const SIZE_CLASSES: Record<"sm" | "md", string> = {
  md: "px-[0.62rem] pt-[0.28rem] pb-[0.22rem] text-[0.72rem]/[1.15] tracking-[0.1em] shadow-stamp",
  sm: "px-[0.42rem] pt-[0.12rem] pb-[0.1rem] text-[0.64rem]/[1.15] tracking-[0.08em] shadow-stamp-sm",
};

const TILT_CLASSES: Record<"left" | "right" | "none", string> = {
  left: "rotate-[-2.5deg]",
  right: "rotate-[2deg]",
  none: "",
};

/** Rubber-stamp label used for statuses, badges and notices. */
export function Stamp({
  children,
  tone = "red",
  size = "md",
  tilt = "none",
  className = "",
  title,
}: StampProps) {
  const classes = [
    STAMP_BASE,
    TONE_CLASSES[tone],
    SIZE_CLASSES[size],
    TILT_CLASSES[tilt],
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span className={classes} title={title}>
      {children}
    </span>
  );
}
