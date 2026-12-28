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
    "stamp",
    `stamp--${tone}`,
    size === "sm" ? "stamp--sm" : "",
    tilt === "left" ? "stamp--tilt-left" : tilt === "right" ? "stamp--tilt-right" : "",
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
