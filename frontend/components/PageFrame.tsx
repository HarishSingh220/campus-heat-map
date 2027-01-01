"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

import { APP_FRAME, APP_SHEET, DESK_FRAME, SHEET } from "@/lib/styles";

function NewspaperRail({
  label,
  reverse = false,
}: {
  label: string;
  reverse?: boolean;
}) {
  return (
    <aside
      aria-hidden="true"
      className="hidden w-10 shrink-0 flex-col items-center justify-between border-x border-ink/25 py-8 xl:flex"
    >
      <span className="size-2 bg-stamp" />
      <span
        className={`[writing-mode:vertical-rl] [text-orientation:mixed] font-body text-xs font-bold uppercase tracking-[0.12em] text-faded ${
          reverse ? "rotate-180" : ""
        }`}
      >
        {label}
      </span>
      <span className="h-16 w-px bg-ink/35" />
      <span className="grid size-8 place-items-center border border-ink font-masthead text-xl text-stamp">
        C
      </span>
    </aside>
  );
}

export function PageFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const showEditorialFrame =
    pathname === "/" || pathname === "/sign-in" || pathname === "/sign-up";

  return (
    <div
      className={`${showEditorialFrame ? DESK_FRAME : APP_FRAME} paper-grain`}
    >
      {showEditorialFrame && (
        <NewspaperRail label="The Campus Chronicle" />
      )}
      <div className={showEditorialFrame ? SHEET : APP_SHEET}>{children}</div>
      {showEditorialFrame && (
        <NewspaperRail
          label="NSUT Dwarka · Map · Events · Notices"
          reverse
        />
      )}
    </div>
  );
}
