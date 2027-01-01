import type { User as SupabaseUser } from "@supabase/supabase-js";

const DISPLAY_NAME_MAX_LENGTH = 80;

/** Same order as public.handle_new_user() in 20261228000004_oauth_profile_metadata.sql. */
const DISPLAY_NAME_KEYS = [
  "display_name",
  "full_name",
  "name",
  "user_name",
  "preferred_username",
] as const;

function metadataString(
  metadata: Record<string, unknown> | undefined,
  key: string,
): string {
  const value = metadata?.[key];
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Best label we can show before the /api/me profile arrives. Uses the same
 * metadata candidate order as the DB trigger (display_name → full_name → name
 * → user_name → preferred_username), falls back to "Reader" in the UI, and
 * never uses the email address.
 */
export function accountDisplayName(user: SupabaseUser | null): string {
  if (!user) return "Reader";
  const metadata = user.user_metadata as Record<string, unknown> | undefined;
  for (const key of DISPLAY_NAME_KEYS) {
    const candidate = metadataString(metadata, key);
    if (candidate.length > 0) {
      // Array.from keeps surrogate pairs intact when truncating to 80 characters.
      return Array.from(candidate)
        .slice(0, DISPLAY_NAME_MAX_LENGTH)
        .join("")
        .trim();
    }
  }
  return "Reader";
}

export const GOOGLE_DOMAIN_MESSAGE =
  "Google sign-in is limited to @nsut.ac.in email addresses.";

export const OAUTH_ONLY_MESSAGE =
  "Only Google and GitHub sign-in are supported.";

/**
 * Checks a signed-in Supabase user against the sign-in rules: provider must be
 * Google or GitHub, and Google accounts must use an @nsut.ac.in address.
 * Returns a readable message when the session is not allowed, else null.
 */
export function oauthIdentityIssue(user: SupabaseUser | null): string | null {
  if (!user) return null;
  const appMetadata = (user.app_metadata ?? {}) as Record<string, unknown>;
  const providers = Array.isArray(appMetadata.providers)
    ? appMetadata.providers
    : [];
  const rawProvider =
    typeof appMetadata.provider === "string" && appMetadata.provider.trim()
      ? appMetadata.provider
      : typeof providers[0] === "string"
        ? providers[0]
        : "";
  const provider = rawProvider.trim().toLowerCase();

  if (provider === "github") return null;
  if (provider === "google") {
    const email = (user.email ?? "").trim().toLowerCase();
    if (/\s/.test(email)) return GOOGLE_DOMAIN_MESSAGE;
    const at = email.indexOf("@");
    const domain = at > 0 ? email.slice(at + 1) : "";
    if (
      domain === "nsut.ac.in" &&
      email.indexOf("@", at + 1) === -1 &&
      email.slice(0, at).length > 0
    ) {
      return null;
    }
    return GOOGLE_DOMAIN_MESSAGE;
  }
  return OAUTH_ONLY_MESSAGE;
}

export function authErrorMessage(message: string | undefined): string {
  const raw = (message ?? "").toLowerCase();
  if (raw.includes("google_domain_not_allowed") || raw.includes("nsut.ac.in")) {
    return GOOGLE_DOMAIN_MESSAGE;
  }
  if (raw.includes("oauth_required")) {
    return OAUTH_ONLY_MESSAGE;
  }
  if (raw.includes("rate limit") || raw.includes("too many")) {
    return "Too many attempts. Wait a moment and try again.";
  }
  if (raw.includes("network") || raw.includes("fetch")) {
    return "Could not reach the sign-in service. Check your connection and try again.";
  }

  // Social sign-in (Google / GitHub) mappings.
  if (
    raw.includes("provider is not enabled") ||
    raw.includes("provider not enabled") ||
    raw.includes("unsupported provider") ||
    raw.includes("provider is disabled") ||
    raw.includes("provider is not configured")
  ) {
    return "That sign-in provider isn’t switched on yet. Try the other one.";
  }
  if (
    raw.includes("access_denied") ||
    raw.includes("access denied") ||
    raw.includes("cancelled") ||
    raw.includes("canceled") ||
    raw.includes("user denied") ||
    raw.includes("denied access")
  ) {
    return "Sign-in was cancelled. Try again with Google or GitHub.";
  }
  if (
    raw.includes("bad_oauth_state") ||
    raw.includes("invalid flow state") ||
    raw.includes("flow state") ||
    raw.includes("oauth state") ||
    raw.includes("state parameter") ||
    raw.includes("code verifier") ||
    raw.includes("code_verifier") ||
    raw.includes("expired") ||
    raw.includes("already used") ||
    raw.includes("already been used")
  ) {
    return "That sign-in link expired or was already used. Try again to get a fresh one.";
  }
  if (
    raw.includes("oauth") ||
    raw.includes("exchange") ||
    raw.includes("social") ||
    raw.includes("authorization") ||
    raw.includes("authorisation") ||
    raw.includes("callback") ||
    raw.includes("provider") ||
    raw.includes("invalid_grant") ||
    raw.includes("server_error") ||
    raw.includes("unexpected_failure") ||
    raw.includes("validation_failed") ||
    raw.includes("identity_already_exists") ||
    raw.includes("already linked")
  ) {
    return "We couldn’t finish that sign-in. Try again with Google or GitHub.";
  }

  // Never echo raw technical text back to readers.
  return "Something went wrong. Try again.";
}
