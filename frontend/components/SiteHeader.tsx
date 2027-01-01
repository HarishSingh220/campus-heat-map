"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { useAuth } from "@/components/AuthProvider";
import { NotificationBell } from "@/components/NotificationBell";
import { useSmoothScroll } from "@/components/SmoothScrollProvider";
import { accountDisplayName } from "@/lib/account";
import { formatEditionDate } from "@/lib/format";
import { buttonClass } from "@/lib/styles";

gsap.registerPlugin(ScrollTrigger);

const DRAWER_ITEMS = [
  { href: "/", label: "Front Page", note: "Today's edition" },
  { href: "/dashboard", label: "Dashboard", note: "Campus overview" },
  { href: "/feed", label: "Feed", note: "Ongoing & upcoming events" },
  { href: "/peers", label: "Peers", note: "Friends on the map" },
  { href: "/forum", label: "Forum", note: "Verified notices & threads" },
  { href: "/societies", label: "Societies", note: "Clubs, societies & their events" },
  { href: "/saved", label: "Saved Events", note: "Events you bookmarked" },
  { href: "/notifications", label: "Notifications", note: "Reminders & society news" },
  { href: "/profile", label: "Profile", note: "Settings & reactions" },
] as const;

const FOCUSABLE_SELECTOR =
  'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

const subscribeNoop = () => () => {};
const getEditionDateSnapshot = () => formatEditionDate(new Date(), "long");
const getEditionDateServerSnapshot = () => "";

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteHeader() {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const { stop, start } = useSmoothScroll();
  const [menuOpen, setMenuOpen] = useState(false);
  const editionDate = useSyncExternalStore(
    subscribeNoop,
    getEditionDateSnapshot,
    getEditionDateServerSnapshot,
  );

  const progressRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);

  // Thin stamp-red reading progress rule driven by scroll position.
  useEffect(() => {
    const bar = progressRef.current;
    if (!bar) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set(bar, { scaleX: 0 });
      return;
    }

    const tween = gsap.fromTo(
      bar,
      { scaleX: 0 },
      {
        scaleX: 1,
        ease: "none",
        scrollTrigger: {
          trigger: document.documentElement,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.2,
        },
      },
    );

    return () => {
      tween.scrollTrigger?.kill();
      tween.kill();
    };
  }, [pathname]);

  // Focus trap, Escape key close, scroll lock, and focus restoration.
  useEffect(() => {
    if (!menuOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        triggerRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    stop();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move initial focus to close button once panel becomes visible.
    const focusTimer = window.setTimeout(() => {
      closeRef.current?.focus();
    }, 30);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
        return;
      }

      if (event.key === "Tab" && drawerRef.current) {
        const focusable = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        );
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || active === first || !drawerRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (
          !active ||
          active === last ||
          !drawerRef.current.contains(active)
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      start();
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen, stop, start]);

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b-2 border-ink bg-newsprint">
        <div className="mx-auto flex h-16 max-w-[78rem] items-center justify-between gap-4 px-4 sm:px-8">
          {/* Brand mark + wordmark */}
          <Link
            href="/"
            className="group flex shrink-0 items-center gap-3 no-underline"
            aria-label="The Campus Chronicle — home"
          >
            <span
              aria-hidden="true"
              className="grid size-9 place-items-center border-2 border-ink bg-ink font-masthead text-xl leading-none text-newsprint transition-colors duration-150 group-hover:border-stamp group-hover:bg-stamp"
            >
              C
            </span>
            <span className="font-headline text-lg font-black text-ink transition-colors duration-150 group-hover:text-stamp sm:text-xl">
              Chronicle
            </span>
          </Link>

          {/* Quiet centered edition date (desktop only) */}
          <p className="hidden truncate font-body text-xs italic text-faded tabular-nums md:block">
            {editionDate || "Campus edition"}
          </p>

          {/* Right actions: subtle auth link + always-visible hamburger */}
          <div className="flex shrink-0 items-center gap-3">
            <NotificationBell />
            {loading ? null : user ? (
              <Link
                href="/profile"
                className="hidden min-h-11 items-center font-body text-sm font-bold text-ink underline-offset-4 hover:text-stamp hover:underline sm:inline-flex"
              >
                {accountDisplayName(user)}
              </Link>
            ) : (
              <Link
                href="/sign-in"
                className="hidden min-h-11 items-center font-body text-sm font-bold text-ink underline-offset-4 hover:text-stamp hover:underline sm:inline-flex"
              >
                Sign in
              </Link>
            )}

            <button
              ref={triggerRef}
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
              aria-controls="site-nav-drawer"
              className="group inline-flex min-h-11 shrink-0 items-center gap-2.5 whitespace-nowrap border-2 border-ink bg-newsprint px-3.5 py-1.5 font-body text-xs font-bold uppercase text-ink transition-colors duration-150 hover:bg-ink hover:text-newsprint"
            >
              <span>Menu</span>
              <span className="flex w-5 flex-col gap-1" aria-hidden="true">
                <span className="h-[2px] w-full bg-current transition-transform duration-150 ease-out group-hover:-translate-y-px" />
                <span className="h-[2px] w-full bg-current transition-opacity duration-150 ease-out group-hover:opacity-60" />
                <span className="h-[2px] w-full bg-current transition-transform duration-150 ease-out group-hover:translate-y-px" />
              </span>
            </button>
          </div>
        </div>

        {/* Reading progress rule */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
        >
          <div
            ref={progressRef}
            className="h-full w-full origin-left scale-x-0 bg-stamp"
          />
        </div>
      </header>

      {/* Slide-in side navigation drawer (all screen sizes) */}
      <div
        id="site-nav-drawer"
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Site navigation"
        aria-hidden={!menuOpen}
        className={`fixed inset-0 z-50 transition-[visibility] duration-300 ${
          menuOpen
            ? "pointer-events-auto visible"
            : "pointer-events-none invisible"
        }`}
      >
        {/* Backdrop scrim */}
        <div
          onClick={closeMenu}
          aria-hidden="true"
          className={`absolute inset-0 bg-ink/45 transition-opacity duration-300 ease-out motion-reduce:transition-none ${
            menuOpen ? "opacity-100" : "opacity-0"
          }`}
        />

        {/* Side sheet sliding in from the right */}
        <div
          data-lenis-prevent
          className={`paper-grain absolute inset-y-0 right-0 flex h-dvh w-full max-w-md flex-col justify-between overflow-y-auto border-l-2 border-ink bg-newsprint px-6 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] transition-transform duration-300 ease-out motion-reduce:transition-none sm:px-8 ${
            menuOpen ? "translate-x-0" : "translate-x-full"
          }`}
        >
          {/* Drawer top bar */}
          <div className="flex items-center justify-between gap-4 border-b-2 border-ink pb-4">
            <span className="font-masthead text-2xl leading-none text-ink">
              The Campus Chronicle
            </span>
            <button
              ref={closeRef}
              type="button"
              onClick={closeMenu}
              aria-label="Close navigation menu"
              tabIndex={menuOpen ? 0 : -1}
              className="grid size-11 shrink-0 place-items-center border-2 border-ink text-ink transition-colors duration-150 hover:bg-ink hover:text-newsprint"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="size-5"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          {/* Drawer links with subtle staggered slide */}
          <nav
            aria-label="Primary navigation"
            className="flex flex-1 flex-col divide-y divide-ink/20 py-4"
          >
            {DRAWER_ITEMS.map((item, index) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={closeMenu}
                  aria-current={active ? "page" : undefined}
                  tabIndex={menuOpen ? 0 : -1}
                  style={{
                    transitionDelay: menuOpen ? `${60 + index * 35}ms` : "0ms",
                  }}
                  className={`group flex items-baseline justify-between gap-4 py-4 no-underline transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none ${
                    menuOpen
                      ? "translate-x-0 opacity-100"
                      : "translate-x-4 opacity-0"
                  }`}
                >
                  <div className="min-w-0">
                    <span
                      className={`block font-headline text-3xl font-black leading-none transition-colors duration-150 sm:text-4xl ${
                        active
                          ? "text-stamp"
                          : "text-ink group-hover:text-stamp"
                      }`}
                    >
                      {item.label}
                    </span>
                    <span className="mt-1 block font-body text-xs text-faded">
                      {item.note}
                    </span>
                  </div>
                  {active ? (
                    <span className="shrink-0 font-body text-xs font-bold text-stamp">
                      Current
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="shrink-0 font-body text-sm font-bold text-ink opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-x-1 group-hover:opacity-100"
                    >
                      Open
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Drawer footer */}
          <div className="border-t-2 border-ink pt-4">
            <p className="mb-3 font-body text-xs italic text-faded tabular-nums">
              {editionDate || "Campus edition"}
            </p>
            <div className="grid grid-cols-2 gap-3">
              {user ? (
                <Link
                  href="/profile"
                  onClick={closeMenu}
                  tabIndex={menuOpen ? 0 : -1}
                  className={`${buttonClass("primary")} col-span-2`}
                >
                  Open profile ({accountDisplayName(user)})
                </Link>
              ) : (
                <>
                  <Link
                    href="/sign-in"
                    onClick={closeMenu}
                    tabIndex={menuOpen ? 0 : -1}
                    className={buttonClass("outline")}
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/sign-up"
                    onClick={closeMenu}
                    tabIndex={menuOpen ? 0 : -1}
                    className={buttonClass("primary")}
                  >
                    Register
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
