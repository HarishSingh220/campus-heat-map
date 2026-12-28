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

export function authErrorMessage(message: string | undefined): string {
  const raw = (message ?? "").toLowerCase();
  if (raw.includes("invalid login credentials")) {
    return "That email and password don’t match our records.";
  }
  if (raw.includes("email not confirmed")) {
    return "Confirm your email address first — the link is in your inbox.";
  }
  if (raw.includes("user already registered") || raw.includes("already registered")) {
    return "An account with that email already exists. Try signing in instead.";
  }
  if (raw.includes("password") && (raw.includes("6 characters") || raw.includes("at least"))) {
    return "That password is too short. Use at least 6 characters.";
  }
  if (raw.includes("unable to validate email") || raw.includes("invalid email")) {
    return "That email address doesn’t look right.";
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
    return "That social sign-in isn’t switched on yet. Use your email and password instead.";
  }
  if (
    raw.includes("access_denied") ||
    raw.includes("access denied") ||
    raw.includes("cancelled") ||
    raw.includes("canceled") ||
    raw.includes("user denied") ||
    raw.includes("denied access")
  ) {
    return "Social sign-in was cancelled. Try again, or use your email and password.";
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
    return "We couldn’t finish that social sign-in. Try again, or use your email and password.";
  }

  // Never echo raw technical text back to readers.
  return "Something went wrong. Try again.";
}
