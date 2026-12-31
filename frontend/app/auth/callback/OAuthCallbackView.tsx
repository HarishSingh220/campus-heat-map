"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { LoadingPanel } from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { oauthIdentityIssue } from "@/lib/account";
import { safeNextPath, signInPath } from "@/lib/format";
import { consumeOAuthNextPath, oauthCallbackError } from "@/lib/oauth";
import { PAGE_PAD } from "@/lib/styles";

const PRIMARY_LINK_CLASSES =
  "inline-flex min-h-11 items-center justify-center border-2 border-ink bg-stamp px-4 py-2 font-body font-bold leading-tight text-newsprint shadow-[3px_3px_0_var(--ink)] transition-colors hover:bg-ink hover:text-newsprint active:translate-x-0.5 active:translate-y-0.5 active:shadow-[1px_1px_0_var(--ink)]";

const SECONDARY_LINK_CLASSES =
  "inline-flex min-h-11 items-center justify-center border-2 border-ink px-4 py-2 font-body font-bold leading-tight text-ink transition-colors hover:bg-ink hover:text-newsprint";

/**
 * Landing view for `/auth/callback`. The browser Supabase client consumes the
 * implicit-flow session from the URL hash; this view waits for AuthProvider to
 * settle, then either returns the reader to their saved path or explains what
 * went wrong.
 */
export function OAuthCallbackView() {
  const router = useRouter();
  const { user, loading, clearSession } = useAuth();

  const [captured, setCaptured] = useState(false);
  const [callbackError, setCallbackError] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [nextPath, setNextPath] = useState("/forum");
  const capturedRef = useRef(false);
  const redirectedRef = useRef(false);

  // Provider/domain check (Google limited to @nsut.ac.in, GitHub allowed).
  const identityIssue = user ? oauthIdentityIssue(user) : null;

  // Read the raw URL and saved return path once on mount, before any redirect
  // or URL clean-up. The ref guard stops React strict mode's double effect
  // from consuming the stored path on the first pass and losing it on the second.
  useEffect(() => {
    if (capturedRef.current) return;
    capturedRef.current = true;
    setCallbackError(
      oauthCallbackError(window.location.search, window.location.hash),
    );
    setNextPath(consumeOAuthNextPath());
    setCaptured(true);
  }, []);

  // Once auth has finished consuming the callback URL, strip provider error
  // details or any leftover token fragment from the address bar and history.
  // This waits for `loading` to settle so supabase-js can read the hash first.
  useEffect(() => {
    if (!captured || loading) return;
    if (window.location.search || window.location.hash) {
      window.history.replaceState(null, "", "/auth/callback");
    }
  }, [captured, loading]);

  // Drop sessions from unsupported providers or non-NSUT Google accounts
  // instead of letting them into the app.
  useEffect(() => {
    if (!identityIssue) return;
    const message = identityIssue;
    const timer = window.setTimeout(() => {
      setIdentityError(message);
      clearSession();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [identityIssue, clearSession]);

  // Redirect only once the callback has been inspected, auth has settled, a
  // reader exists, the identity is allowed, and the provider reported no error.
  useEffect(() => {
    if (
      !captured ||
      loading ||
      callbackError !== null ||
      identityIssue !== null ||
      !user
    ) {
      return;
    }
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    router.replace(safeNextPath(nextPath));
  }, [
    captured,
    loading,
    callbackError,
    identityIssue,
    user,
    nextPath,
    router,
  ]);

  const failed =
    captured &&
    !loading &&
    (callbackError !== null ||
      identityIssue !== null ||
      identityError !== null ||
      !user);
  const errorMessage =
    callbackError ??
    identityError ??
    identityIssue ??
    "The sign-in didn’t come through. Try again, or head back to the front page.";

  return (
    <div className={PAGE_PAD}>
      <div className="mx-auto max-w-2xl">
        {failed ? (
          <div role="alert" className="border-2 border-ink p-5 sm:p-6">
            <Stamp tone="red" tilt="left">
              Stop press
            </Stamp>
            <h1 className="mt-4 font-headline text-3xl font-black leading-[1.02] tracking-[-0.015em] sm:text-4xl">
              We couldn’t finish signing you in
            </h1>
            <p className="mt-3 max-w-[55ch] leading-relaxed text-ink/90">
              {errorMessage}
            </p>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href={signInPath(nextPath)}
                className={PRIMARY_LINK_CLASSES}
              >
                Try signing in again
              </Link>
              <Link href="/" className={SECONDARY_LINK_CLASSES}>
                Back to the front page
              </Link>
            </div>
          </div>
        ) : (
          <LoadingPanel label="Checking your press pass…" lines={2} />
        )}
      </div>
    </div>
  );
}
