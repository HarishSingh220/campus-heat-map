"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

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
        className="hidden w-56 shrink-0 border-r-2 border-ink bg-newsprint desk:block"
      >
        <nav className="sticky top-0 flex flex-col gap-1 p-4">
          <p className="mb-2 px-3 font-body text-[0.68rem] font-bold uppercase tracking-[0.16em] text-faded">
            Menu
          </p>
          {APP_NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center border-2 px-3 py-2 font-body text-sm font-bold transition-colors ${
                  active
                    ? "border-ink bg-stamp text-newsprint shadow-chip"
                    : "border-transparent text-ink hover:border-ink hover:bg-newsprint-dim"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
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
