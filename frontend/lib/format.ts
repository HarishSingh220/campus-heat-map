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
