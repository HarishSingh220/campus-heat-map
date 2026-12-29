import Link from "next/link";
import type { ReactNode } from "react";

import { Stamp } from "@/components/Stamp";
import { formatClock, signInPath, signUpPath } from "@/lib/format";
import { buttonClass } from "@/lib/styles";

const SKELETON_WIDTHS = ["w-full", "w-11/12", "w-4/5", "w-2/3", "w-3/4"];

export function SkeletonLines({
  count = 3,
  className = "",
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={`space-y-2.5 ${className}`}>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className={`h-3.5 bg-ink/15 motion-safe:animate-pulse ${
            SKELETON_WIDTHS[index % SKELETON_WIDTHS.length]
          }`}
        />
      ))}
    </div>
  );
}

export function LoadingPanel({
  label = "Setting type…",
  lines = 3,
  className = "",
}: {
  label?: string;
  lines?: number;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`border-2 border-ink p-5 sm:p-6 ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Stamp tone="ink" size="sm">
          Loading
        </Stamp>
        <span className="text-faded italic">{label}</span>
      </div>
      <SkeletonLines count={lines} className="mt-4" />
    </div>
  );
}

export function InlineAlert({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      role="alert"
      className={`border-l-4 border-stamp bg-newsprint-dim px-3 py-2 text-sm font-bold leading-snug text-stamp ${className}`}
    >
      {children}
    </p>
  );
}

export function ErrorPanel({
  title = "Stop press",
  message,
  code,
  onRetry,
  retryLabel = "Try again",
  className = "",
}: {
  title?: string;
  message: string;
  code?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={`border-2 border-ink p-5 sm:p-6 ${className}`}
    >
      <Stamp tone="red" tilt="left">
        Stop press
      </Stamp>
      <h2 className="mt-4 font-headline text-2xl font-extrabold leading-tight">
        {title}
      </h2>
      <p className="mt-2 max-w-[55ch] leading-relaxed text-ink/90">{message}</p>
      {code ? (
        <p className="mt-2 font-body text-xs uppercase tracking-[0.12em] text-faded">
          Reference: {code}
        </p>
      ) : null}
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className={`${buttonClass("outline")} mt-4`}
        >
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}

export function EmptyPanel({
  stamp = "Nothing filed",
  title,
  children,
  tilt = "right",
  className = "",
}: {
  stamp?: string;
  title: string;
  children?: ReactNode;
  tilt?: "left" | "right" | "none";
  className?: string;
}) {
  return (
    <div className={`border-2 border-ink p-5 sm:p-6 ${className}`}>
      <Stamp tone="faded" tilt={tilt}>
        {stamp}
      </Stamp>
      <h2 className="mt-4 font-headline text-2xl font-extrabold leading-tight">
        {title}
      </h2>
      {children ? (
        <div className="mt-2 max-w-[58ch] space-y-3 leading-relaxed text-ink/90">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function PermissionPanel({
  stamp = "Not yet verified",
  title,
  children,
  className = "",
}: {
  stamp?: string;
  title: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`relative border-2 border-stamp p-5 sm:p-6 ${className}`}
    >
      <Stamp tone="red" tilt="left">
        {stamp}
      </Stamp>
      <h2 className="mt-4 font-headline text-2xl font-extrabold leading-tight sm:text-3xl">
        {title}
      </h2>
      {children ? (
        <div className="mt-3 max-w-[60ch] space-y-3 leading-relaxed">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function SignInNotice({
  next = "/forum",
  title = "Sign in to continue",
  message = "This part of the Chronicle is for signed-in readers.",
  stamp = "Subscribers only",
  showSignUp = true,
  headingLevel = "h2",
  className = "",
  children,
}: {
  next?: string;
  title?: string;
  message?: string;
  stamp?: string;
  showSignUp?: boolean;
  /** Use "h1" when the notice is the whole page (e.g. a notice detail gate). */
  headingLevel?: "h1" | "h2";
  className?: string;
  children?: ReactNode;
}) {
  const Heading = headingLevel;
  return (
    <div className={`border-2 border-ink p-5 sm:p-6 ${className}`}>
      <Stamp tone="ink" tilt="left">
        {stamp}
      </Stamp>
      <Heading className="mt-4 font-headline text-2xl font-extrabold leading-tight sm:text-3xl">
        {title}
      </Heading>
      <p className="mt-2 max-w-[55ch] leading-relaxed text-ink/90">{message}</p>
      {children ? (
        <div className="mt-3 max-w-[55ch] text-[0.97rem] leading-relaxed text-ink/90">
          {children}
        </div>
      ) : null}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <Link href={signInPath(next)} className={buttonClass("primary")}>
          Sign in
        </Link>
        {showSignUp ? (
          <Link href={signUpPath(next)} className={buttonClass("outline")}>
            Create an account
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function StaleNotice({
  loadedAt,
  onRetry,
  refreshing = false,
  message = "Couldn’t refresh.",
}: {
  loadedAt: number | null;
  onRetry: () => void;
  refreshing?: boolean;
  message?: string;
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-2 border-ink px-4 py-3"
    >
      <Stamp tone="faded" size="sm">
        Stale copy
      </Stamp>
      <p className="min-w-0 flex-1 text-sm leading-snug text-ink">
        {message}{" "}
        {loadedAt !== null
          ? `Showing the edition from ${formatClock(loadedAt)}.`
          : "Showing the last edition we received."}
      </p>
      <button
        type="button"
        onClick={onRetry}
        disabled={refreshing}
        className={buttonClass("outline", { size: "sm" })}
      >
        {refreshing ? "Refreshing…" : "Try again"}
      </button>
    </div>
  );
}
