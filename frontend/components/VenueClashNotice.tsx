import Link from "next/link";

import { Stamp } from "@/components/Stamp";
import { formatZonedDateTime, pluralize } from "@/lib/format";
import { LINK_UNDERLINE } from "@/lib/styles";
import type { VenueClash } from "@/lib/types";

interface VenueClashNoticeProps {
  clashes: VenueClash[];
  loading?: boolean;
  className?: string;
}

/**
 * Non-blocking venue clash warning shown while filing or editing an event when
 * another published notice overlaps the same venue and time. Renders nothing
 * when there are no clashes and no check is running.
 */
export function VenueClashNotice({
  clashes,
  loading = false,
  className = "",
}: VenueClashNoticeProps) {
  if (clashes.length === 0) {
    if (!loading) return null;
    return (
      <p
        role="status"
        aria-live="polite"
        className={`text-sm italic text-faded ${className}`}
      >
        Checking the diary for overlapping events at this venue…
      </p>
    );
  }

  return (
    <section
      aria-label="Venue clash warning"
      aria-live="polite"
      className={`border-2 border-stamp bg-newsprint-dim p-4 ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Stamp tone="red" tilt="left">
          Venue clash
        </Stamp>
        <p className="min-w-0 flex-1 text-sm font-bold leading-snug text-ink">
          {clashes.length === 1
            ? "Another published event overlaps this venue and time."
            : `${pluralize(clashes.length, "published event")} overlap this venue and time.`}
        </p>
      </div>
      <ul className="mt-3 space-y-2.5">
        {clashes.map((clash) => (
          <li
            key={clash.id}
            className="border-t border-ink/30 pt-2.5 first:border-t-0 first:pt-0"
          >
            <Link
              href={`/forum/${clash.id}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${clash.event_name} (opens in a new tab)`}
              className={`inline-flex min-h-11 items-center font-headline text-base font-bold leading-tight text-ink ${LINK_UNDERLINE}`}
            >
              {clash.event_name}
            </Link>
            <p className="text-sm leading-snug text-ink/90">
              {clash.location.name} ·{" "}
              {formatZonedDateTime(clash.starts_at, clash.timezone)} to{" "}
              {formatZonedDateTime(clash.ends_at, clash.timezone)}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm leading-snug text-faded">
        You can still submit this notice — check with the other organiser if
        you need the same space.
      </p>
    </section>
  );
}
