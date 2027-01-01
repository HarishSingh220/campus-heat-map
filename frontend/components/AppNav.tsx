"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { buttonClass } from "@/lib/styles";

const APP_NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/feed", label: "Feed" },
  { href: "/peers", label: "Peers" },
  { href: "/forum", label: "Forum" },
  { href: "/societies", label: "Societies" },
  { href: "/saved", label: "Saved" },
  { href: "/notifications", label: "Notifications" },
  { href: "/profile", label: "Profile" },
] as const;

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Shared navigation for app routes:
 * - Desktop (`desk:` / 900px+): left sidebar
 * - Mobile: fixed bottom navigation bar
 */
export function AppNav() {
  const pathname = usePathname();

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        aria-label="App navigation"
        className="hidden w-64 shrink-0 flex-col border-r-2 border-ink bg-newsprint text-ink desk:flex"
      >
        <div className="border-b border-ink/25 px-5 py-6">
          <p className="font-masthead text-2xl leading-none text-ink">
            The Chronicle
          </p>
          <div className="mt-4 h-1 w-12 bg-stamp" />
          <p className="mt-3 font-body text-xs font-bold uppercase tracking-[0.16em] text-faded">
            Reader&apos;s desk
          </p>
        </div>

        <nav aria-label="Sections" className="flex flex-1 flex-col gap-2 p-4">
          <p className="mb-1 px-3 font-body text-xs font-bold uppercase tracking-[0.16em] text-faded">
            Sections
          </p>
          {APP_NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={
                  active
                      ? `${buttonClass("primary", { block: true })} justify-start font-body text-base`
                      : "flex min-h-12 items-center border-2 border-transparent px-4 py-3 font-body text-base font-bold text-ink transition-colors hover:border-ink hover:bg-newsprint-dim"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-ink/25 px-5 py-4">
          <p className="font-headline text-sm font-bold">Campus edition</p>
          <p className="mt-1 text-xs leading-relaxed text-newsprint/65">
            Notices, societies and people from around NSUT Dwarka.
          </p>
        </div>
      </aside>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="App navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-newsprint desk:hidden"
      >
        <ul className="grid grid-cols-4">
          {APP_NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href} className="min-w-0">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-14 items-center justify-center break-words px-0.5 py-1 text-center font-body text-[0.62rem] font-bold uppercase leading-[1.1] tracking-[0.02em] transition-colors min-[390px]:text-[0.68rem] min-[390px]:tracking-[0.04em] ${
                    active
                      ? "bg-stamp text-newsprint"
                      : "text-ink hover:bg-newsprint-dim"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
