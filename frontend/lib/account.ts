import type { User as SupabaseUser } from "@supabase/supabase-js";

/** Best label we can show before the /api/me profile arrives. */
export function accountDisplayName(user: SupabaseUser | null): string {
  if (!user) return "Reader";
  const metadata = user.user_metadata as Record<string, unknown> | undefined;
  const displayName =
    typeof metadata?.display_name === "string" ? metadata.display_name.trim() : "";
  if (displayName.length > 0) return displayName;
  if (user.email) {
    const local = user.email.split("@")[0]?.trim();
    if (local) return local;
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
  return message && message.trim().length > 0
    ? message
    : "Something went wrong. Try again.";
}
