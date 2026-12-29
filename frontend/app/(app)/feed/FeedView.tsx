"use client";

import { Stamp } from "@/components/Stamp";
import { PAGE_PAD } from "@/lib/styles";

export function FeedView() {
  return (
    <div className={PAGE_PAD}>
      <header className="border-b-2 border-ink pb-6">
        <Stamp tone="ink" size="sm">
          Placeholder
        </Stamp>
        <h1 className="mt-3 font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] sm:text-5xl">
          Feed
        </h1>
        <p className="mt-3 max-w-[58ch] text-[1.05rem] leading-relaxed text-ink/90">
          Ongoing and upcoming events happening across campus.
        </p>
      </header>

      <div className="mt-7 flex min-h-64 items-center justify-center border-2 border-dashed border-ink/50 p-6 text-center">
        <p className="text-sm italic text-faded">
          Ongoing and upcoming events feed will go here.
        </p>
      </div>
    </div>
  );
}
