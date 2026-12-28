"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { useAuth } from "@/components/AuthProvider";
import { accountDisplayName } from "@/lib/account";
import { formatEditionDate } from "@/lib/format";
import { RULE_DOUBLE } from "@/lib/styles";

const NAV_ITEMS = [
  { href: "/", label: "Front Page" },
  { href: "/forum", label: "The Forum" },
  { href: "/me", label: "Your Desk" },
] as const;

const emptySubscribe = () => () => {};
const getLongDate = () => formatEditionDate(new Date(), "long");
const getShortDate = () => formatEditionDate(new Date(), "short");
const getServerDate = () => "";

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The masthead, dateline and section navigation of the Chronicle. */
export function SiteHeader() {
  const pathname = usePathname();
  const { user, loading, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  // Rendered empty on the server, then filled in after hydration so the date
  // is always the reader's today and never a build-time artefact.
  const longDate = useSyncExternalStore(
    emptySubscribe,
    getLongDate,
    getServerDate,
  );
  const shortDate = useSyncExternalStore(
    emptySubscribe,
    getShortDate,
    getServerDate,
  );

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError(null);
    try {
      await signOut();
    } catch {
      setSignOutError("Couldn’t sign out. Try again.");
    } finally {
      setSigningOut(false);
    }
  };

  const displayName = accountDisplayName(user);

  return (
    <header className="border-b-2 border-ink">
      <div className="px-4 pt-4 sm:px-8 sm:pt-5">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 font-body text-[0.66rem] font-bold uppercase tracking-[0.14em] text-ink sm:text-xs">
          <span className="truncate">Vol. I, No. 1</span>
          <span className="hidden text-center sm:block">Campus Edition</span>
          <span className="truncate text-right">
            <span className="sm:hidden">{shortDate}</span>
            <span className="hidden sm:inline">{longDate}</span>
          </span>
        </div>

        <div className={`${RULE_DOUBLE} mt-2`} />

        <div className="flex items-center justify-center py-3 sm:py-4">
          <Link
            href="/"
            aria-label="The Campus Chronicle — front page"
            className="text-center font-masthead text-[clamp(2.05rem,8.6vw,4.35rem)] leading-none tracking-[-0.01em] text-ink transition-colors hover:text-stamp"
          >
            The Campus Chronicle
          </Link>
        </div>

        <div className={RULE_DOUBLE} />

        <p className="py-2 text-center font-body text-sm italic text-faded sm:text-[0.95rem]">
          Campus events, pinned to the map and reported by the people who were
          there.
        </p>
      </div>

      <nav aria-label="Primary" className="border-t-2 border-ink">
        <div className="flex flex-col lg:flex-row">
          <ul className="grid flex-1 grid-cols-3">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li
                  key={item.href}
                  className="border-r border-ink/40 last:border-r-0"
                >
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-12 items-center justify-center px-2 py-2 text-center font-body text-[0.78rem] font-bold uppercase leading-tight tracking-[0.12em] transition-colors sm:text-sm ${
                      active
                        ? "bg-ink text-newsprint"
                        : "text-ink hover:bg-stamp hover:text-newsprint"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="flex min-h-12 flex-wrap items-stretch border-t border-ink lg:border-l lg:border-t-0">
            {loading ? (
              <span className="flex min-h-12 flex-1 items-center justify-center px-4 text-sm italic text-faded lg:flex-none">
                Checking the rolls…
              </span>
            ) : user ? (
              <>
                <div className="flex min-w-0 flex-1 items-center gap-2 px-4 py-2 lg:flex-none">
                  <span
                    className="max-w-[10.5rem] truncate text-sm font-bold sm:max-w-[14rem]"
                    title={displayName}
                  >
                    {displayName}
                  </span>
                  {signOutError ? (
                    <span
                      role="alert"
                      className="text-xs font-bold text-stamp"
                    >
                      {signOutError}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={signingOut}
                  className="flex min-h-12 items-center justify-center border-l border-ink px-4 font-body text-xs font-bold uppercase tracking-[0.1em] transition-colors hover:bg-ink hover:text-newsprint disabled:opacity-60"
                >
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/sign-in"
                  className="flex min-h-12 flex-1 items-center justify-center border-r border-ink px-4 font-body text-sm font-bold transition-colors hover:bg-ink hover:text-newsprint lg:flex-none"
                >
                  Sign in
                </Link>
                <Link
                  href="/sign-up"
                  className="flex min-h-12 flex-1 items-center justify-center px-4 font-body text-sm font-bold text-stamp transition-colors hover:bg-stamp hover:text-newsprint lg:flex-none"
                >
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}
