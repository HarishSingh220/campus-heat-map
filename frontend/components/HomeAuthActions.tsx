"use client";

import Link from "next/link";

import { useAuth } from "@/components/AuthProvider";
import { accountDisplayName } from "@/lib/account";
import { buttonClass, LINK_UNDERLINE } from "@/lib/styles";

/**
 * Session-aware links for the front page. The rest of the home page is static
 * so it stays a server component.
 */
export function HomeAuthActions({
  variant = "hero",
}: {
  variant?: "hero" | "status";
}) {
  const { user, loading } = useAuth();

  if (variant === "hero") {
    if (loading) {
      return (
        <span
          className={`${buttonClass("outline")} pointer-events-none opacity-70`}
        >
          Checking the rolls…
        </span>
      );
    }
    return (
      <Link
        href={user ? "/profile" : "/sign-up"}
        className={buttonClass("outline")}
      >
        {user ? "Open your profile" : "Create an account"}
      </Link>
    );
  }

  return (
    <div className="border-t border-ink/40 pt-4">
      {loading ? (
        <p className="text-sm italic text-faded">Checking the rolls…</p>
      ) : user ? (
        <div className="space-y-2">
          <p className="text-sm">
            Signed in as{" "}
            <span className="font-bold">{accountDisplayName(user)}</span>.
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Link
              href="/profile"
              className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center text-sm font-bold`}
            >
              Go to your desk
            </Link>
            <Link
              href="/forum/new"
              className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center text-sm font-bold`}
            >
              Post an event
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm leading-relaxed">
            Already have a press pass?{" "}
            <Link
              href="/sign-in"
              className={`${LINK_UNDERLINE} font-bold text-ink`}
            >
              Sign in
            </Link>
            .
          </p>
          <p className="text-sm leading-relaxed text-faded">
            New here?{" "}
            <Link
              href="/sign-up"
              className={`${LINK_UNDERLINE} font-bold text-ink`}
            >
              Create an account
            </Link>{" "}
            with your campus email.
          </p>
        </div>
      )}
    </div>
  );
}
