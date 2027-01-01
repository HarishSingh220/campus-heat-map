const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const longEditionFormatter = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  // year: "numeric", 
});

const shortEditionFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function parseDate(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(iso: string): string {
  const date = parseDate(iso);
  return date ? dateFormatter.format(date) : "Date unknown";
}

/* --------------------------------------------------------------------------
   Event timing in the event’s own timezone
   -------------------------------------------------------------------------- */

export function isValidTimeZone(timeZone: string): boolean {
  const trimmed = timeZone.trim();
  if (trimmed.length === 0) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

function safeTimeZone(timeZone: string | null | undefined): string {
  if (typeof timeZone === "string" && isValidTimeZone(timeZone)) {
    return timeZone.trim();
  }
  return "UTC";
}

/** Short zone name such as IST or BST, falling back to GMT+5:30. */
export function timeZoneAbbreviation(timeZone: string | null | undefined): string {
  const zone = safeTimeZone(timeZone);
  let fallback = "";
  for (const locale of ["en-IN", "en-GB", "en-US"]) {
    try {
      const parts = new Intl.DateTimeFormat(locale, {
        timeZone: zone,
        timeZoneName: "short",
      }).formatToParts(new Date());
      const value = parts.find((part) => part.type === "timeZoneName")?.value;
      if (!value) continue;
      if (/^[A-Z]{2,5}$/.test(value)) return value;
      if (!fallback) fallback = value;
    } catch {
      // Try the next locale, then fall back to the zone id.
    }
  }
  return fallback || zone;
}

/** Input label such as “Asia/Kolkata (IST)”. */
export function timeZoneLabel(timeZone: string | null | undefined): string {
  if (typeof timeZone !== "string") return "";
  const zone = timeZone.trim();
  if (zone.length === 0) return "";
  if (!isValidTimeZone(zone)) return zone;
  const abbreviation = timeZoneAbbreviation(zone);
  return abbreviation === zone ? zone : `${zone} (${abbreviation})`;
}

interface ZoneFormatters {
  dateParts: Intl.DateTimeFormat;
  shortDate: Intl.DateTimeFormat;
  time: Intl.DateTimeFormat;
  zonedDateTime: Intl.DateTimeFormat;
  localInput: Intl.DateTimeFormat;
}

const zoneFormatterCache = new Map<string, ZoneFormatters>();

function getZoneFormatters(timeZone: string): ZoneFormatters {
  const zone = safeTimeZone(timeZone);
  const cached = zoneFormatterCache.get(zone);
  if (cached) return cached;
  const created: ZoneFormatters = {
    dateParts: new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
    shortDate: new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      day: "numeric",
      month: "short",
    }),
    time: new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }),
    zonedDateTime: new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }),
    localInput: new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }),
  };
  zoneFormatterCache.set(zone, created);
  return created;
}

function partsToRecord(
  formatter: Intl.DateTimeFormat,
  date: Date,
): Record<string, string> {
  const record: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") record[part.type] = part.value;
  }
  return record;
}

/** 14 Feb 2027 in the given timezone with no leading “Sat,” prefix issues. */
function fullDateInZone(date: Date, timeZone: string): string {
  const parts = partsToRecord(getZoneFormatters(timeZone).dateParts, date);
  return `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}`;
}

function shortDateInZone(date: Date, timeZone: string): string {
  return getZoneFormatters(timeZone).shortDate.format(date);
}

function timeInZone(date: Date, timeZone: string): string {
  return getZoneFormatters(timeZone).time.format(date);
}

export interface EventTiming {
  valid: boolean;
  allDay: boolean;
  timeZone: string;
  timeZoneAbbr: string;
  startWeekday: string;
  startDay: string;
  startMonth: string;
  startYear: string;
  dateLabel: string;
  timeLabel: string;
  rangeLabel: string;
}

const INVALID_TIMING_BASE = {
  valid: false,
  allDay: false,
  timeZone: "UTC",
  timeZoneAbbr: "UTC",
  startWeekday: "",
  startDay: "—",
  startMonth: "",
  startYear: "",
  dateLabel: "Date to be confirmed",
  timeLabel: "",
  rangeLabel: "Date to be confirmed",
};

export function getEventTiming(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  allDay: boolean,
  timeZone: string | null | undefined,
): EventTiming {
  const zone = safeTimeZone(timeZone);
  const abbr = timeZoneAbbreviation(zone);
  const start = startsAt ? parseDate(startsAt) : null;
  if (!start) {
    return {
      ...INVALID_TIMING_BASE,
      allDay,
      timeZone: zone,
      timeZoneAbbr: abbr,
    };
  }
  const end = endsAt ? parseDate(endsAt) : null;
  const startParts = partsToRecord(getZoneFormatters(zone).dateParts, start);
  const startDayKey = `${startParts.year}-${startParts.month}-${startParts.day}`;
  const endParts = end
    ? partsToRecord(getZoneFormatters(zone).dateParts, end)
    : null;
  const endDayKey = endParts
    ? `${endParts.year}-${endParts.month}-${endParts.day}`
    : null;

  const startLabel = fullDateInZone(start, zone);
  let dateLabel = startLabel;
  if (end && endDayKey && endDayKey !== startDayKey) {
    dateLabel = `${shortDateInZone(start, zone)} – ${fullDateInZone(end, zone)}`;
  }

  let timeLabel: string;
  if (allDay) {
    timeLabel = "all day";
  } else if (end && endDayKey === startDayKey) {
    timeLabel = `${timeInZone(start, zone)} – ${timeInZone(end, zone)}`;
  } else {
    timeLabel = timeInZone(start, zone);
  }
  const timeLabelWithZone = `${timeLabel} ${abbr}`.trim();

  return {
    valid: true,
    allDay,
    timeZone: zone,
    timeZoneAbbr: abbr,
    startWeekday: startParts.weekday ?? "",
    startDay: startParts.day ?? "",
    startMonth: startParts.month ?? "",
    startYear: startParts.year ?? "",
    dateLabel,
    timeLabel: timeLabelWithZone,
    rangeLabel: `${dateLabel}, ${timeLabelWithZone}`,
  };
}

/** Full zoned date-time label, e.g. “14 Feb 2027, 6:00 pm IST”. */
export function formatZonedDateTime(
  iso: string,
  timeZone: string | null | undefined,
): string {
  const date = parseDate(iso);
  if (!date) return "Date unknown";
  const zone = safeTimeZone(timeZone);
  return `${getZoneFormatters(zone).zonedDateTime.format(date)} ${timeZoneAbbreviation(zone)}`;
}

/** Convert an ISO instant to a `datetime-local` value in the given timezone. */
export function isoToLocalDateTimeInput(
  iso: string,
  timeZone: string | null | undefined,
): string {
  const date = parseDate(iso);
  if (!date) return "";
  const parts = partsToRecord(
    getZoneFormatters(safeTimeZone(timeZone)).localInput,
    date,
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = partsToRecord(getZoneFormatters(timeZone).localInput, date);
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    0,
  );
  return asUtc - Math.floor(date.getTime() / 60000) * 60000;
}

/**
 * Interpret a `datetime-local` value (“YYYY-MM-DDTHH:mm”) as wall-clock time in
 * the given IANA timezone and return the matching ISO instant.
 */
export function localDateTimeToIso(
  value: string,
  timeZone: string,
): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }
  const zone = safeTimeZone(timeZone);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const check = new Date(utcGuess);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  let offset = zoneOffsetMs(new Date(utcGuess), zone);
  let timestamp = utcGuess - offset;
  const refinedOffset = zoneOffsetMs(new Date(timestamp), zone);
  if (refinedOffset !== offset) {
    offset = refinedOffset;
    timestamp = utcGuess - offset;
  }
  const result = new Date(timestamp);
  return Number.isNaN(result.getTime()) ? null : result.toISOString();
}

export function formatDateTime(iso: string): string {
  const date = parseDate(iso);
  return date ? dateTimeFormatter.format(date) : "Date unknown";
}

export function formatClock(timestamp: number): string {
  return timeFormatter.format(new Date(timestamp));
}

export function formatEditionDate(date: Date, style: "long" | "short"): string {
  return style === "long"
    ? longEditionFormatter.format(date)
    : shortEditionFormatter.format(date);
}

export function formatCoordinates(lat: number, lng: number): string {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(5)}° ${ns}, ${Math.abs(lng).toFixed(5)}° ${ew}`;
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export function pluralize(
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

const relativeTimeFormatter = new Intl.RelativeTimeFormat("en", {
  numeric: "auto",
});

/** Short human distance to an ISO timestamp, e.g. "3 hours ago" or "in 2 days". */
export function formatRelativeTime(iso: string, now: number): string {
  const date = parseDate(iso);
  if (!date) return "Time unknown";
  const diffSeconds = Math.round((date.getTime() - now) / 1000);
  const abs = Math.abs(diffSeconds);
  if (abs < 45) return "just now";
  if (abs < 3600) {
    return relativeTimeFormatter.format(Math.round(diffSeconds / 60), "minute");
  }
  if (abs < 86400) {
    return relativeTimeFormatter.format(Math.round(diffSeconds / 3600), "hour");
  }
  if (abs < 604800) {
    return relativeTimeFormatter.format(Math.round(diffSeconds / 86400), "day");
  }
  return formatDate(iso);
}

const AUTH_PATH_PREFIXES = ["/sign-in", "/sign-up", "/auth/callback"] as const;

function isAuthPath(path: string): boolean {
  return AUTH_PATH_PREFIXES.some(
    (prefix) =>
      path === prefix ||
      path.startsWith(`${prefix}?`) ||
      path.startsWith(`${prefix}#`) ||
      path.startsWith(`${prefix}/`),
  );
}

/**
 * Only allow same-origin relative paths after sign-in, never absolute,
 * protocol-relative, backslash or control-character tricks. Browsers strip
 * ASCII tab/newline characters and treat backslashes as slashes while
 * resolving URLs, so "/\t/evil.com" would otherwise escape the origin.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/forum";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\u0000-\u001f\u007f\\]/.test(trimmed)
  ) {
    return "/forum";
  }

  let resolved: URL;
  try {
    resolved = new URL(trimmed, "https://next-path.invalid");
  } catch {
    return "/forum";
  }
  if (resolved.origin !== "https://next-path.invalid") {
    return "/forum";
  }

  const path = `${resolved.pathname}${resolved.search}${resolved.hash}`;
  return isAuthPath(path) ? "/forum" : path;
}

export function signInPath(next: string): string {
  return `/sign-in?next=${encodeURIComponent(safeNextPath(next))}`;
}

export function signUpPath(next: string): string {
  return `/sign-up?next=${encodeURIComponent(safeNextPath(next))}`;
}
