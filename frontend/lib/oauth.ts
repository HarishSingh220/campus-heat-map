import { authErrorMessage } from "@/lib/account";
import { safeNextPath } from "@/lib/format";
import { supabase } from "@/lib/supabase";

export type OAuthProvider = "google" | "github";

/**
 * sessionStorage key holding the sanitized in-app path to return to after the
 * OAuth round trip. sessionStorage is scoped to the tab, so it survives the
 * redirect to the provider and back without leaking into other tabs.
 */
const OAUTH_NEXT_PATH_KEY = "campus-chronicle.oauth.next-path";

function readStored(key: string): string | null {
  try {
    if (typeof window === "undefined") return null;
    return window.sessionStorage.getItem(key);
  } catch {
    // Safari private mode and blocked storage can throw; treat as empty.
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    if (typeof window === "undefined") return;
    window.sessionStorage.setItem(key, value);
  } catch {
    // Storage unavailable: OAuth still proceeds and returns to /forum.
  }
}

function clearStored(key: string): void {
  try {
    if (typeof window === "undefined") return;
    window.sessionStorage.removeItem(key);
  } catch {
    // Nothing to clean up when storage is unavailable.
  }
}

/**
 * Starts the Supabase social sign-in redirect for Google or GitHub.
 *
 * Saves the sanitized return path first so the callback can send the reader
 * back where they were headed. Returns `null` when the browser is navigating
 * to the provider, or a readable message when sign-in could not start. The
 * browser client keeps its default implicit flow and redirects to
 * `/auth/callback`, which consumes the returned session.
 */
export async function startOAuth(
  provider: OAuthProvider,
  nextPath: string,
): Promise<string | null> {
  writeStored(OAUTH_NEXT_PATH_KEY, safeNextPath(nextPath));

  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      clearStored(OAUTH_NEXT_PATH_KEY);
      return authErrorMessage(error.message);
    }
    if (!data?.url) {
      clearStored(OAUTH_NEXT_PATH_KEY);
      return authErrorMessage(undefined);
    }
    return null;
  } catch (caught) {
    clearStored(OAUTH_NEXT_PATH_KEY);
    return authErrorMessage(
      caught instanceof Error ? caught.message : undefined,
    );
  }
}

/**
 * Reads and removes the saved return path. Safe to call more than once: the
 * second call falls back to /forum, and the value is always sanitized.
 */
export function consumeOAuthNextPath(): string {
  const stored = readStored(OAUTH_NEXT_PATH_KEY);
  clearStored(OAUTH_NEXT_PATH_KEY);
  return safeNextPath(stored);
}

const ERROR_FIELDS = [
  "error_description",
  "error_message",
  "error_code",
  "error",
] as const;

function parseParams(raw: string): URLSearchParams {
  return new URLSearchParams(raw.trim().replace(/^[?#]/, ""));
}

/**
 * Reads a Supabase or provider error from the callback query string and hash.
 * Returns a plain-English message, or `null` when neither carries an error.
 */
export function oauthCallbackError(search: string, hash: string): string | null {
  const sources = [parseParams(search), parseParams(hash)];

  const pick = (key: string): string => {
    for (const source of sources) {
      const value = source.get(key)?.trim();
      if (value) return value;
    }
    return "";
  };

  const fields = ERROR_FIELDS.map(pick).filter(Boolean);
  if (fields.length === 0) return null;

  // Newlines/control characters in a crafted URL shouldn't break the mapping.
  const raw = fields.join(" ").replace(/\s+/g, " ").trim();

  // Prefix with the protocol so any unfamiliar provider error lands on the
  // readable social-sign-in fallback instead of echoing raw technical text.
  return authErrorMessage(`oauth ${raw}`);
}
