import { getEventTiming } from "@/lib/format";

interface EventDateBlockProps {
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  timeZone: string;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Newspaper dateline block: weekday strip, big day numeral and month in a
 * square ink-bordered box. Decorative — pair it with the full date range text
 * elsewhere in the same card.
 */
export function EventDateBlock({
  startsAt,
  endsAt,
  allDay,
  timeZone,
  size = "md",
  className = "",
}: EventDateBlockProps) {
  const timing = getEventTiming(startsAt, endsAt, allDay, timeZone);
  if (!timing.valid) return null;
  const small = size === "sm";

  return (
    <div
      aria-hidden="true"
      className={`${
        small ? "w-[3.6rem]" : "w-[4.35rem]"
      } shrink-0 border-2 border-ink bg-newsprint text-center ${className}`}
    >
      <p className="border-b border-ink/50 bg-ink px-1 py-0.5 font-body text-[0.6rem]/[1.2] font-bold uppercase tracking-[0.12em] text-newsprint">
        {timing.startWeekday}
      </p>
      <p
        className={`${
          small ? "text-[1.55rem]" : "text-[2rem]"
        } px-1 font-headline font-black leading-[1.08] tabular-nums`}
      >
        {timing.startDay}
      </p>
      <p className="border-t border-ink/40 px-1 pb-1 font-body text-[0.62rem]/[1.25] font-bold uppercase tracking-[0.12em]">
        {timing.startMonth}
      </p>
    </div>
  );
}
