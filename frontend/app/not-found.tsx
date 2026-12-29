import Link from "next/link";

import { Stamp } from "@/components/Stamp";
import { buttonClass, PAGE_PAD } from "@/lib/styles";

export default function NotFound() {
  return (
    <div className={PAGE_PAD}>
      <div className="mx-auto max-w-2xl border-2 border-ink p-5 sm:p-8">
        <Stamp tone="red" tilt="left">
          404 — Not on file
        </Stamp>
        <h1 className="mt-4 font-headline text-3xl font-black leading-tight sm:text-4xl">
          This page never made the edition.
        </h1>
        <p className="mt-3 max-w-[52ch] leading-relaxed text-ink/90">
          The address may be misspelled, or the notice may have been taken
          down. The front page and the forum are still on the stands.
        </p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <Link href="/" className={buttonClass("primary")}>
            Back to the front page
          </Link>
          <Link href="/forum" className={buttonClass("outline")}>
            Read the forum
          </Link>
        </div>
      </div>
    </div>
  );
}
