"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { AuthShell } from "@/components/AuthShell";
import { useAuth } from "@/components/AuthProvider";
import { LoadingPanel } from "@/components/Feedback";
import { OAuthButtons } from "@/components/OAuthButtons";
import { safeNextPath, signUpPath } from "@/lib/format";
import { LINK_UNDERLINE } from "@/lib/styles";

export function SignInView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));
  const { user, loading } = useAuth();

  const alreadySignedIn = !loading && user !== null;

  useEffect(() => {
    if (alreadySignedIn) {
      router.replace(nextPath);
    }
  }, [alreadySignedIn, nextPath, router]);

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
          title: "Google or GitHub only",
          body: "Press passes are issued through Google or GitHub. Google sign-in is limited to @nsut.ac.in addresses; GitHub accounts are always welcome.",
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
            Sign in with Google or GitHub to open your press pass.
          </p>

          <OAuthButtons nextPath={nextPath} />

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
          </div>
        </>
      )}
    </AuthShell>
  );
}
