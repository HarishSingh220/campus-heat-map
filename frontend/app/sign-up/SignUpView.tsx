"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { AuthShell } from "@/components/AuthShell";
import { useAuth } from "@/components/AuthProvider";
import { LoadingPanel } from "@/components/Feedback";
import { OAuthButtons } from "@/components/OAuthButtons";
import { safeNextPath, signInPath } from "@/lib/format";
import { LINK_UNDERLINE } from "@/lib/styles";

export function SignUpView() {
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
      stamp="Join the staff"
      stampTone="ink"
      title="Create your account"
      deck="A byline, a desk and a place on the noticeboard — free to every reader on campus."
      notes={[
        {
          title: "One account, one byline",
          body: "Your name from Google or GitHub becomes your byline beside comments and any notices you post later. You can change it any time from your desk.",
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
      ) : (
        <>
          <h2 className="font-headline text-2xl font-extrabold leading-tight">
            New contributor
          </h2>
          <p className="mt-1 text-sm text-faded">
            Join with Google or GitHub. Google sign-up accepts{" "}
            <strong className="font-bold text-ink">@nsut.ac.in</strong> addresses
            only.
          </p>

          <OAuthButtons nextPath={nextPath} />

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
