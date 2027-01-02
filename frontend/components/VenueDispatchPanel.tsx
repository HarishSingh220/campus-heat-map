import Link from "next/link";

import { Stamp } from "@/components/Stamp";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { formatCrowdBlockCount } from "@/lib/campus-map";
import { getEventTiming } from "@/lib/format";
import { buttonClass, FACT_LABEL, LINK_UNDERLINE } from "@/lib/styles";
import type { Topic } from "@/lib/types";

interface VenueDispatchPanelProps {
  topic: Topic | null;
  pending: boolean;
  missing: boolean;
  inBounds: boolean;
  crowdCount: number | null;
  onClear: () => void;
}

function ClearButton({ onClear }: { onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      className={`${buttonClass("outline", { size: "sm" })} min-w-11`}
      aria-label="Clear selected event from the map"
    >
      Clear selection
    </button>
  );
}

/**
 * Venue dispatch shown above the campus map for the selected event. Built from
 * public notice metadata only; the crowd line is an aggregate 36 m block count
 * and appears only when the API returned a tile for that block.
 */
export function VenueDispatchPanel({
  topic,
  pending,
  missing,
  inBounds,
  crowdCount,
  onClear,
}: VenueDispatchPanelProps) {
  if (pending) {
    return (
      <section
        aria-label="Venue dispatch"
        aria-busy="true"
        className="mb-4 border-2 border-ink bg-newsprint p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Stamp tone="ink" size="sm">
              Venue dispatch
            </Stamp>
            <p
              role="status"
              aria-live="polite"
              className="mt-2 text-sm italic text-faded"
            >
              Looking up that notice on the map…
            </p>
          </div>
          <ClearButton onClear={onClear} />
        </div>
      </section>
    );
  }

  if (missing || !topic) {
    return (
      <section
        aria-label="Venue dispatch"
        className="mb-4 border-2 border-ink bg-newsprint p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Stamp tone="faded" size="sm">
              Venue dispatch
            </Stamp>
            <p className="mt-2 max-w-[58ch] text-sm leading-relaxed text-ink/90">
              That event notice couldn’t be loaded. It may have been taken
              down, or it isn’t available to this account yet.
            </p>
          </div>
          <ClearButton onClear={onClear} />
        </div>
      </section>
    );
  }

  const timing = getEventTiming(
    topic.starts_at,
    topic.ends_at,
    topic.all_day,
    topic.timezone,
  );
  const societyName = topic.society_ref?.name ?? topic.society.trim();
  const hostLine =
    topic.host.trim() && societyName
      ? `${topic.host.trim()} · ${societyName}`
      : topic.host.trim() || societyName || "Host not listed";
  const venueName = topic.location?.name?.trim() || "Venue not listed";
  const goingCount = topic.rsvp?.going_count ?? 0;

  return (
    <section
      aria-label="Venue dispatch"
      className="mb-4 border-2 border-ink bg-newsprint p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Stamp tone="red" size="sm">
              Venue dispatch
            </Stamp>
            {topic.society_ref?.verified ? <VerifiedSeal /> : null}
          </div>
          <h2 className="mt-2 break-words text-balance font-headline text-2xl font-extrabold leading-tight tracking-[-0.01em]">
            <Link
              href={`/forum/${topic.id}`}
              className={`decoration-1 underline-offset-4 hover:text-stamp hover:underline ${LINK_UNDERLINE}`}
            >
              {topic.event_name}
            </Link>
          </h2>
          <p className="mt-1.5 text-sm leading-snug text-ink/90">
            {timing.valid ? timing.rangeLabel : "Date to be confirmed"}
          </p>
          <p className="mt-1 text-sm leading-snug text-ink/90">
            <span className={FACT_LABEL}>Venue</span> {venueName}
          </p>
          <p className="mt-0.5 text-sm leading-snug text-ink/90">
            <span className={FACT_LABEL}>Host</span> {hostLine}
          </p>
          <p className="mt-0.5 text-sm leading-snug text-ink/90">
            <span className={FACT_LABEL}>Going</span>{" "}
            <span className="tabular-nums">{goingCount}</span>
          </p>

          {crowdCount !== null ? (
            <p className="mt-3 border-l-4 border-ink bg-newsprint-dim px-3 py-2 text-sm font-bold leading-snug text-ink">
              {formatCrowdBlockCount(crowdCount)}
            </p>
          ) : null}

          {!inBounds ? (
            <p className="mt-3 border-l-4 border-stamp bg-newsprint-dim px-3 py-2 text-sm leading-snug text-ink">
              This venue is outside the 3D campus map bounds, so it has no pin
              here. Open the notice for its map pin and coordinates.
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link
              href={`/forum/${topic.id}`}
              className={buttonClass("primary", { size: "sm" })}
            >
              Read notice
            </Link>
            <ClearButton onClear={onClear} />
          </div>
        </div>
      </div>
    </section>
  );
}
