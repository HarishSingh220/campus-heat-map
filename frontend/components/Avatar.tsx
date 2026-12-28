"use client";

import { useState } from "react";

import { initialsOf } from "@/lib/format";

interface AvatarProps {
  src: string | null | undefined;
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps["size"]>, string> = {
  sm: "h-8 w-8 text-[0.7rem]",
  md: "h-11 w-11 text-base",
  lg: "h-20 w-20 text-2xl",
};

const SIZE_PIXELS: Record<NonNullable<AvatarProps["size"]>, number> = {
  sm: 32,
  md: 44,
  lg: 80,
};

/** Square avatar with an initials fallback if there is no image or it fails to load. */
export function Avatar({ src, name, size = "md", className = "" }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const usableSrc = src && failedSrc !== src ? src : null;
  const sizeClass = SIZE_CLASSES[size];
  const pixels = SIZE_PIXELS[size];

  if (usableSrc) {
    return (
      // Remote avatar URLs are user supplied, so next/image can't be configured ahead of time.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={usableSrc}
        alt=""
        width={pixels}
        height={pixels}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(usableSrc)}
        className={`${sizeClass} shrink-0 border-2 border-ink bg-newsprint-dim object-cover ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} inline-flex shrink-0 items-center justify-center border-2 border-ink bg-ink font-headline font-bold leading-none text-newsprint ${className}`}
    >
      {initialsOf(name)}
    </span>
  );
}
