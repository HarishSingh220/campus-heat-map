"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { SHEET_CONTENT, SHEET_PAGE } from "@/lib/styles";

/**
 * The page as a sheet of newsprint: each route lands with a single spin-in,
 * skipped when the reader prefers reduced motion.
 */
export function SheetMotion({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <main id="main" tabIndex={-1} className={SHEET_CONTENT}>
      <div key={pathname} className={SHEET_PAGE}>
        {children}
      </div>
    </main>
  );
}
