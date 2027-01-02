import type { Metadata } from "next";
import Link from "next/link";

import { CampusMapFrame } from "@/components/CampusMapFrame";
import { buttonClass, PAGE_PAD } from "@/lib/styles";

export const metadata: Metadata = {
  title: "Campus map",
  description:
    "Explore the NSUT Dwarka campus map, its consent-based approximate crowd counts and upcoming event venue pins.",
};

export default function CampusMapPage() {
  return (
    <main id="main" className={PAGE_PAD}>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-stamp">
            Place · Campus edition
          </p>
          <h1 className="mt-1 font-headline text-3xl font-black text-ink">
            Campus map
          </h1>
          <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-faded">
            Counts, including a count of one, appear only for fresh locations
            shared with consent. Names and precise positions are never shown.
            Signed-in readers also see upcoming event venues as pins on the
            map.{" "}
            <Link href="/profile" className="font-bold underline">
              Manage map visibility in your profile
            </Link>
            .
          </p>
        </div>
        <Link href="/" className={buttonClass("outline", { size: "sm" })}>
          Back to the edition
        </Link>
      </header>
      <CampusMapFrame expanded />
    </main>
  );
}
