import { timingSafeEqual } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminPanelView } from "./AdminPanelView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Copy desk",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    noarchive: true,
    nosnippet: true,
  },
};

const MIN_KEY_LENGTH = 32;

function keysMatch(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  if (providedBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(providedBytes, expectedBytes);
}

/**
 * Hidden editorial desk. The URL segment must match the server-only
 * ADMIN_PANEL_KEY env var; any other path returns the normal 404. The expected
 * env value is never imported into client code.
 */
export default async function CopyDeskPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const expected = (process.env.ADMIN_PANEL_KEY ?? "").trim();
  if (expected.length < MIN_KEY_LENGTH) {
    notFound();
  }

  const { key } = await params;
  if (!keysMatch(key, expected)) {
    notFound();
  }

  return <AdminPanelView />;
}
