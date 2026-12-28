"use client";

import { usePathname, useSearchParams } from "next/navigation";

/**
 * The current in-app path including its query string, suitable for the `next`
 * parameter on /sign-in and /sign-up. Because it reads the query string, the
 * calling tree needs a <Suspense> boundary on statically rendered routes.
 */
export function useCurrentPath(fallback: string): string {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const base = pathname && pathname.length > 0 ? pathname : fallback;
  const query = searchParams.toString();
  return query.length > 0 ? `${base}?${query}` : base;
}
