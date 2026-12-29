"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { AuthShell } from "@/components/AuthShell";
import { useAuth } from "@/components/AuthProvider";
import { InlineAlert, LoadingPanel } from "@/components/Feedback";
import { OAuthButtons } from "@/components/OAuthButtons";
import { Stamp } from "@/components/Stamp";
import { authErrorMessage } from "@/lib/account";
import { LIMITS } from "@/lib/constants";
import { safeNextPath, signInPath } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import {
  buttonClass,
  FIELD_HINT,
  FIELD_INPUT,
  FIELD_LABEL,
  LINK_UNDERLINE,
} from "@/lib/styles";

export function SignUpView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));
  const { user, loading } = useAuth();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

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

    const name = displayName.trim();
    if (name.length === 0) {
      setError("Add the display name you want readers to see.");
      return;
    }
    if (name.length > LIMITS.displayName) {
      setError(
        `Display names can be up to ${LIMITS.displayName} characters long.`,
      );
      return;
    }
    if (password.length < 6) {
      setError("Use a password of at least 6 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { display_name: name },
          emailRedirectTo:
            typeof window !== "undefined"
              ? `${window.location.origin}${nextPath}`
              : undefined,
        },
      });

      if (signUpError) {
        setError(authErrorMessage(signUpError.message));
        setSubmitting(false);
        return;
      }

      if (data.session) {
        // Confirmation is switched off: Supabase signed us straight in.
        router.replace(nextPath);
        return;
      }

      // Confirmation is required: show the check-your-inbox state instead of
      // pretending the reader is signed in.
      setPendingEmail(email.trim());
      setSubmitting(false);
    } catch (caught) {
      setError(
        authErrorMessage(caught instanceof Error ? caught.message : undefined),
      );
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      stamp="Join the staff"
      stampTone="ink"
      title="Create your account"
      deck="A byline, a desk and a place on the noticeboard — free to every reader on campus."
      notes={[
        {
          title: "One account, one byline",
          body: "The display name you choose appears beside your comments and any notices you post later. You can change it any time from your desk.",
        },
        {
          title: "Verification comes next",
          body: "New accounts can read, react and comment straight away. Posting events opens up once a society officer or the union desk verifies your account.",
        },
        {
          title: "No location tracking",
          body: "Creating an account never asks for your device location. Event pins are placed by hand on the venue.",
        },
      ]}
    >
      {loading || alreadySignedIn ? (
        <LoadingPanel label="Preparing your press pass…" lines={2} />
      ) : pendingEmail ? (
        <div role="status" className="space-y-4">
          <Stamp tone="red" tilt="right">
            Check your inbox
          </Stamp>
          <h2 className="font-headline text-2xl font-extrabold leading-tight">
            One more step: confirm your email.
          </h2>
          <p className="leading-relaxed">
            We’ve sent a confirmation link to{" "}
            <strong className="break-all">{pendingEmail}</strong>. Open it to
            activate your account, then sign in with your email and password.
          </p>
          <p className="text-sm leading-relaxed text-faded">
            Nothing after a few minutes? Check your spam or promotions folder.
            You won’t be able to sign in until the address is confirmed.
          </p>
          <Link href={signInPath(nextPath)} className={buttonClass("primary")}>
            Go to sign in
          </Link>
        </div>
      ) : (
        <>
          <h2 className="font-headline text-2xl font-extrabold leading-tight">
            New contributor
          </h2>
          <p className="mt-1 text-sm text-faded">
            It takes less than a minute. Use Google, GitHub or your email.
          </p>

          <OAuthButtons nextPath={nextPath} disabled={submitting} />

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error ? <InlineAlert>{error}</InlineAlert> : null}

            <div>
              <label htmlFor="sign-up-name" className={FIELD_LABEL}>
                Display name
              </label>
              <input
                id="sign-up-name"
                name="display_name"
                type="text"
                autoComplete="nickname"
                spellCheck={false}
                required
                maxLength={LIMITS.displayName}
                value={displayName}
                onChange={(event) => {
                  setDisplayName(event.target.value);
                  if (error) setError(null);
                }}
                aria-describedby="sign-up-name-hint"
                aria-invalid={error ? true : undefined}
                className={FIELD_INPUT}
                placeholder="e.g. Ada Lovelace"
              />
              <p id="sign-up-name-hint" className={FIELD_HINT}>
                This is the byline readers will see, up to{" "}
                {LIMITS.displayName} characters.
              </p>
            </div>

            <div>
              <label htmlFor="sign-up-email" className={FIELD_LABEL}>
                Email
              </label>
              <input
                id="sign-up-email"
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
                aria-describedby="sign-up-email-hint"
                aria-invalid={error ? true : undefined}
                className={FIELD_INPUT}
                placeholder="you@campus.ac.uk"
              />
              <p id="sign-up-email-hint" className={FIELD_HINT}>
                A campus email helps with verification later. We use it only
                for sign-in and account notices.
              </p>
            </div>

            <div>
              <label htmlFor="sign-up-password" className={FIELD_LABEL}>
                Password
              </label>
              <div className="relative">
                <input
                  id="sign-up-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError(null);
                  }}
                  aria-describedby="sign-up-password-hint"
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
              <p id="sign-up-password-hint" className={FIELD_HINT}>
                At least 6 characters.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={buttonClass("primary", { block: true })}
            >
              {submitting ? "Creating your account…" : "Create account"}
            </button>
          </form>

          <div className="mt-5 border-t border-ink/40 pt-4 text-sm leading-relaxed">
            <p>
              Already have a press pass?{" "}
              <Link
                href={signInPath(nextPath)}
                className={`${LINK_UNDERLINE} font-bold`}
              >
                Sign in
              </Link>
              .
            </p>
          </div>
        </>
      )}
    </AuthShell>
  );
}
