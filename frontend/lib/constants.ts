/** Emoji the API accepts for topic reactions, in display order. */
export const ALLOWED_REACTIONS = [
  "👍",
  "❤️",
  "😂",
  "🎉",
  "🔥",
  "👀",
  "😮",
  "😢",
] as const;

export type AllowedReaction = (typeof ALLOWED_REACTIONS)[number];

export const REACTION_LABELS: Record<AllowedReaction, string> = {
  "👍": "thumbs up",
  "❤️": "heart",
  "😂": "laugh",
  "🎉": "celebrate",
  "🔥": "fire",
  "👀": "eyes",
  "😮": "surprised",
  "😢": "sad",
};

export function reactionLabel(emoji: string): string {
  return REACTION_LABELS[emoji as AllowedReaction] ?? "emoji";
}

/** Starting point for the venue picker. Used only as a map centre, never as a user location. */
export const DEFAULT_CAMPUS = {
  lat: 51.5246,
  lng: -0.134,
  label: "UCL Bloomsbury campus, central London (default)",
} as const;

export const PAGE_SIZE = 20;

/** Default event timezone and common suggestions for the timezone field. */
export const DEFAULT_EVENT_TIMEZONE = "Asia/Kolkata";

export const TIMEZONE_SUGGESTIONS = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC",
] as const;

/**
 * Character caps mirrored from backend/app/schemas.py and the CHECK
 * constraints in supabase/migrations (profiles, forum_topics, forum_comments).
 */
export const LIMITS = {
  eventName: 120,
  description: 5000,
  host: 120,
  society: 120,
  locationName: 200,
  placeId: 255,
  comment: 2000,
  displayName: 80,
  avatarUrl: 500,
  bio: 300,
} as const;
