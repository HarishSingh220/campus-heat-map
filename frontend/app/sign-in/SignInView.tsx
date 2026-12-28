"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { AuthShell } from "@/components/AuthShell";
import { useAuth } from "@/components/AuthProvider";
import { InlineAlert, LoadingPanel } from "@/components/Feedback";
import { OAuthButtons } from "@/components/OAuthButtons";
import { authErrorMessage } from "@/lib/account";
import { safeNextPath, signUpPath } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import {
  buttonClass,
  FIELD_INPUT,
  FIELD_LABEL,
  LINK_UNDERLINE,
} from "@/lib/styles";

export function SignInView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));
  const { user, loading } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const alreadySignedIn = !loading && user !== null && !submitting;

  useEffect(() => {
    if (alreadySignedIn) {
      router.replace(nextPath);
    }
  }, [alreadySignedIn, nextPath, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(authErrorMessage(signInError.message));
        setSubmitting(false);
        return;
      }
      router.replace(nextPath);
    } catch (caught) {
      setError(
        authErrorMessage(caught instanceof Error ? caught.message : undefined),
      );
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      stamp="Press pass"
      title="Sign in to the Chronicle"
      deck="Pick up where you left off: react to notices, join the comments and post events."
      notes={[
        {
          title: "Your byline, your account",
          body: "Signing in lets you react to notices, comment on events and manage the notices you’ve filed. Your email is never shown on the forum.",
        },
        {
          title: "Posting needs verification",
          body: "Any reader can sign in and join the conversation. Filing a new event is limited to verified contributors, so the noticeboard stays trustworthy.",
        },
      ]}
    >
      {loading || alreadySignedIn ? (
        <LoadingPanel label="Checking your press pass…" lines={2} />
      ) : (
        <>
          <h2 className="font-headline text-2xl font-extrabold leading-tight">
            Returning reader
          </h2>
          <p className="mt-1 text-sm text-faded">
            Use Google or GitHub, or the email and password you signed up with.
          </p>

          <OAuthButtons nextPath={nextPath} disabled={submitting} />

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error ? <InlineAlert>{error}</InlineAlert> : null}

            <div>
              <label htmlFor="sign-in-email" className={FIELD_LABEL}>
                Email
              </label>
              <input
                id="sign-in-email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                spellCheck={false}
                required
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (error) setError(null);
                }}
                aria-invalid={error ? true : undefined}
                className={FIELD_INPUT}
                placeholder="you@campus.ac.uk"
              />
            </div>

            <div>
              <label htmlFor="sign-in-password" className={FIELD_LABEL}>
                Password
              </label>
              <div className="relative">
                <input
                  id="sign-in-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError(null);
                  }}
                  aria-invalid={error ? true : undefined}
                  className={`${FIELD_INPUT} pr-20`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute right-1 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center px-2 text-sm font-bold underline underline-offset-2 hover:text-stamp"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={buttonClass("primary", { block: true })}
            >
              {submitting ? "Checking the rolls…" : "Sign in"}
            </button>
          </form>

          <div className="mt-5 border-t border-ink/40 pt-4 text-sm leading-relaxed">
            <p>
              New to the Chronicle?{" "}
              <Link
                href={signUpPath(nextPath)}
                className={`${LINK_UNDERLINE} font-bold`}
              >
                Create an account
              </Link>
              .
            </p>
            <p className="mt-2 text-faded">
              Didn’t get your confirmation email? Check your spam folder, then
              try signing in again — we’ll tell you if the address still needs
              confirming.
            </p>
          </div>
        </>
      )}
    </AuthShell>
  );
}
