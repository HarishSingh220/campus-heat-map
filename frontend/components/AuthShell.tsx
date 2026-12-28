import type { ReactNode } from "react";

import { Stamp, type StampTone } from "@/components/Stamp";
import { PAGE_PAD, RULE_DOUBLE } from "@/lib/styles";

interface AuthShellProps {
  stamp: string;
  stampTone?: StampTone;
  title: string;
  deck: string;
  notes: ReadonlyArray<{ title: string; body: string }>;
  children: ReactNode;
}

/** Two-column editorial wrapper for the sign-in and sign-up slips. */
export function AuthShell({
  stamp,
  stampTone = "red",
  title,
  deck,
  notes,
  children,
}: AuthShellProps) {
  return (
    <div className={PAGE_PAD}>
      <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-12">
        <div className="min-w-0">
          <Stamp tone={stampTone} tilt="left">
            {stamp}
          </Stamp>
          <h1 className="mt-4 font-headline text-4xl font-black leading-[0.98] tracking-[-0.015em] text-balance sm:text-5xl">
            {title}
          </h1>
          <p className="mt-4 max-w-[36ch] font-headline text-xl italic leading-snug text-faded">
            {deck}
          </p>

          <div className={`${RULE_DOUBLE} my-6 max-w-xl`} />

          <dl className="max-w-[52ch] space-y-5">
            {notes.map((note) => (
              <div key={note.title}>
                <dt className="font-headline text-lg font-bold leading-snug">
                  {note.title}
                </dt>
                <dd className="mt-1 leading-relaxed text-ink/90">{note.body}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="min-w-0 border-2 border-ink p-5 sm:p-6 lg:mt-1">
          {children}
        </div>
      </div>
    </div>
  );
}
