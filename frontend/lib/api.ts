import { supabase } from "@/lib/supabase";
import type {
  AdminEvent,
  AdminEventResponse,
  AdminEventsParams,
  AdminEventsResponse,
  AdminSessionResponse,
  Society,
  AdminSocietyClaimDecisionInput,
  AdminSocietyClaimResponse,
  AdminSocietyClaimsParams,
  AdminSocietyClaimsResponse,
  AdminSocietyResponse,
  AdminSocietyInput,
  AdminSocietiesParams,
  AdminUser,
  AdminUserResponse,
  AdminUsersParams,
  AdminUsersResponse,
  ApiErrorEnvelope,
  AttendeesResponse,
  CheckinCodeResponse,
  CheckinResponse,
  CoHostsResponse,
  Comment,
  CommentResponse,
  CreateAdminSocietyInput,
  CreateCommentInput,
  CreateTopicInput,
  CreateTopicResponse,
  EventMedia,
  FeedbackListResponse,
  FeedbackResponse,
  FollowSocietyResponse,
  HealthResponse,
  MediaResponse,
  NotificationsResponse,
  PageParams,
  ReactedTopicsResponse,
  ReactionSummary,
  ReactionsResponse,
  RsvpResponse,
  RsvpStatus,
  RsvpSummary,
  SocietyAnalytics,
  SocietyAnalyticsResponse,
  SocietyClaimResponse,
  SocietyDetailResponse,
  SocietyRef,
  SocietiesResponse,
  Topic,
  TopicDetailResponse,
  TopicResponse,
  TopicsParams,
  TopicsResponse,
  UpdateAdminEventInput,
  UpdateAdminUserInput,
  UpdateMeInput,
  UpdateTopicInput,
  User,
  UserResponse,
  VenueClashParams,
  VenueClashesResponse,
} from "@/lib/types";

const LOCAL_API_URL = "http://localhost:5000";

// Full 127.0.0.0/8 IPv4 loopback range with valid octets (0–255).
const IPV4_LOOPBACK_PATTERN =
  /^127(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return (
    host === "localhost" ||
    host === "::1" ||
    host === "[::1]" ||
    host === "0.0.0.0" ||
    IPV4_LOOPBACK_PATTERN.test(host)
  );
}

function isLoopbackApiUrl(url: string): boolean {
  try {
    return isLoopbackHostname(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * Resolve the API base URL at request time.
 *
 * - `configuredRaw` is the build-time `NEXT_PUBLIC_API_URL` (may be undefined).
 * - `pageHostname` is `window.location.hostname` in the browser, undefined on SSR.
 *
 * Rules:
 * - Explicit `""` forces same-origin `/api` (`""`) everywhere (preserves `??` semantics).
 * - Whitespace-only values are treated as unset, so a stray blank env in local dev
 *   still falls back to the local API.
 * - A loopback configured URL (localhost / ::1 / [::1] / 0.0.0.0 / 127.0.0.0/8) is kept on
 *   loopback pages and during SSR, but ignored on any non-loopback page so a hosted
 *   build never calls a localhost URL baked in at build time.
 * - A non-loopback configured URL (or unparseable value) is used as-is on any host.
 * - Unset: localhost pages use the local Flask API, hosted pages use same-origin `/api`;
 *   without a page hostname (SSR/build), development uses the local API and production
 *   returns `""`.
 */
export function resolveApiBaseUrl(
  configuredRaw: string | undefined,
  pageHostname?: string,
): string {
  if (configuredRaw === undefined) {
    if (pageHostname === undefined) {
      return process.env.NODE_ENV === "development" ? LOCAL_API_URL : "";
    }
    return isLoopbackHostname(pageHostname) ? LOCAL_API_URL : "";
  }

  const configured = configuredRaw.trim();
  if (configured === "") {
    if (configuredRaw === "") return "";
    return resolveApiBaseUrl(undefined, pageHostname);
  }

  const normalized = configured.replace(/\/+$/, "");
  if (
    isLoopbackApiUrl(normalized) &&
    pageHostname !== undefined &&
    !isLoopbackHostname(pageHostname)
  ) {
    return "";
  }
  return normalized;
}

/** Resolve the API base URL lazily for the current page. */
function apiBaseUrl(): string {
  const pageHostname =
    typeof window !== "undefined" ? window.location.hostname : undefined;
  return resolveApiBaseUrl(process.env.NEXT_PUBLIC_API_URL, pageHostname);
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

/** Normalise anything thrown by a request into an ApiError for display. */
export function toApiError(error: unknown): ApiError {
  if (isApiError(error)) return error;
  if (isAbortError(error)) {
    return new ApiError(0, "aborted", "The request was cancelled.");
  }
  return new ApiError(
    0,
    "network_error",
    "Could not reach the server. Check your connection and try again.",
  );
}

function fallbackMessage(status: number): string {
  switch (status) {
    case 400:
      return "That request didn’t look right. Check the details and try again.";
    case 401:
      return "Your session has expired. Please sign in again.";
    case 403:
      return "You don’t have permission to do that.";
    case 404:
      return "We couldn’t find that.";
    case 409:
      return "That conflicts with something already on file.";
    case 422:
      return "Some of those details weren’t accepted.";
    case 429:
      return "Too many requests. Wait a moment and try again.";
    default:
      return status >= 500
        ? "The server hit a snag. Try again in a moment."
        : "Something went wrong. Try again.";
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  adminToken?: string;
}

async function getAuthorizationHeaders(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, signal, adminToken } = options;

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(await getAuthorizationHeaders()),
  };
  if (adminToken) {
    headers["X-Admin-Token"] = adminToken;
  }

  let payload: FormData | string | undefined;
  if (body instanceof FormData) {
    // Let the browser set the multipart boundary on Content-Type.
    payload = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method,
      headers,
      body: payload,
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiError(
      0,
      "network_error",
      "Could not reach the server. Check your connection and try again.",
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const raw = await response.text();
  let parsed: unknown = null;
  if (raw.length > 0) {
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const envelope = parsed as Partial<ApiErrorEnvelope> | null;
    const code =
      typeof envelope?.error?.code === "string" && envelope.error.code.length > 0
        ? envelope.error.code
        : `http_${response.status}`;
    const message =
      typeof envelope?.error?.message === "string" &&
      envelope.error.message.length > 0
        ? envelope.error.message
        : fallbackMessage(response.status);
    throw new ApiError(response.status, code, message);
  }

  if (parsed === null) {
    throw new ApiError(
      response.status,
      "bad_response",
      "The server sent back something we couldn’t read. Try again.",
    );
  }

  return parsed as T;
}

function pageQuery(params: PageParams): string {
  const search = new URLSearchParams();
  if (params.limit !== undefined) search.set("limit", String(params.limit));
  if (params.offset !== undefined) search.set("offset", String(params.offset));
  const query = search.toString();
  return query.length > 0 ? `?${query}` : "";
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return request<HealthResponse>("/api/health", { signal });
}

export async function getMe(signal?: AbortSignal): Promise<User> {
  const response = await request<UserResponse>("/api/me", { signal });
  return response.user;
}

export async function updateMe(
  input: UpdateMeInput,
  signal?: AbortSignal,
): Promise<User> {
  const response = await request<UserResponse>("/api/me", {
    method: "PATCH",
    body: input,
    signal,
  });
  return response.user;
}

export async function getMyReactions(
  params: PageParams = {},
  signal?: AbortSignal,
): Promise<ReactedTopicsResponse> {
  return request<ReactedTopicsResponse>(`/api/me/reactions${pageQuery(params)}`, {
    signal,
  });
}

export async function getTopics(
  params: TopicsParams = {},
  signal?: AbortSignal,
): Promise<TopicsResponse> {
  const search = new URLSearchParams();
  if (params.limit !== undefined) search.set("limit", String(params.limit));
  if (params.offset !== undefined) search.set("offset", String(params.offset));
  if (params.view) search.set("view", params.view);
  const query = search.toString();
  return request<TopicsResponse>(
    `/api/forum/topics${query.length > 0 ? `?${query}` : ""}`,
    { signal },
  );
}

export async function updateTopic(
  id: string,
  input: UpdateTopicInput,
  signal?: AbortSignal,
): Promise<Topic> {
  const response = await request<TopicResponse>(
    `/api/forum/topics/${encodeURIComponent(id)}`,
    { method: "PATCH", body: input, signal },
  );
  return response.topic;
}

export async function setRsvp(
  topicId: string,
  status: RsvpStatus,
  signal?: AbortSignal,
): Promise<RsvpSummary> {
  const response = await request<RsvpResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/rsvp`,
    { method: "PUT", body: { status }, signal },
  );
  return response.rsvp;
}

/**
 * Clear the signed-in reader’s RSVP. The API may answer 204 or return the
 * refreshed summary; callers treat `null` as “re-fetch to be sure”.
 */
export async function clearRsvp(
  topicId: string,
  signal?: AbortSignal,
): Promise<RsvpSummary | null> {
  const response = await request<RsvpResponse | undefined>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/rsvp`,
    { method: "DELETE", signal },
  );
  return response?.rsvp ?? null;
}

export async function getAttendees(
  topicId: string,
  signal?: AbortSignal,
): Promise<AttendeesResponse> {
  return request<AttendeesResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/attendees`,
    { signal },
  );
}

function sanitizeIcsFilename(raw: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/^\.+/, "")
    .trim();
  if (cleaned.length === 0) return "event.ics";
  return cleaned.toLowerCase().endsWith(".ics") ? cleaned : `${cleaned}.ics`;
}

function icsFilenameFromDisposition(header: string | null): string {
  if (!header) return "event.ics";
  const utf8Match = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header);
  const plainMatch = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  const raw = utf8Match?.[1] ?? plainMatch?.[1] ?? "";
  if (!raw) return "event.ics";
  try {
    return sanitizeIcsFilename(decodeURIComponent(raw.trim()));
  } catch {
    return sanitizeIcsFilename(raw.trim());
  }
}

/**
 * Fetch the event’s calendar file with the session’s Bearer token and trigger
 * a browser download. Returns the chosen filename.
 */
export async function downloadIcs(topicId: string): Promise<string> {
  const headers: Record<string, string> = {
    Accept: "text/calendar",
    ...(await getAuthorizationHeaders()),
  };
  let response: Response;
  try {
    response = await fetch(
      `${apiBaseUrl()}/api/forum/topics/${encodeURIComponent(topicId)}/calendar.ics`,
      { headers, cache: "no-store" },
    );
  } catch {
    throw new ApiError(
      0,
      "network_error",
      "Could not reach the server. Check your connection and try again.",
    );
  }
  if (!response.ok) {
    const raw = await response.text().catch(() => "");
    let envelope: Partial<ApiErrorEnvelope> | null = null;
    if (raw.length > 0) {
      try {
        envelope = JSON.parse(raw) as Partial<ApiErrorEnvelope>;
      } catch {
        envelope = null;
      }
    }
    const code =
      typeof envelope?.error?.code === "string" && envelope.error.code.length > 0
        ? envelope.error.code
        : `http_${response.status}`;
    const message =
      typeof envelope?.error?.message === "string" &&
      envelope.error.message.length > 0
        ? envelope.error.message
        : fallbackMessage(response.status);
    throw new ApiError(response.status, code, message);
  }
  const blob = await response.blob();
  const filename = icsFilenameFromDisposition(
    response.headers.get("Content-Disposition"),
  );
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return filename;
}

export async function getSocieties(
  params: PageParams = {},
  signal?: AbortSignal,
): Promise<SocietiesResponse> {
  return request<SocietiesResponse>(`/api/societies${pageQuery(params)}`, {
    signal,
  });
}

export async function getSociety(
  slug: string,
  signal?: AbortSignal,
): Promise<SocietyDetailResponse> {
  return request<SocietyDetailResponse>(
    `/api/societies/${encodeURIComponent(slug)}`,
    { signal },
  );
}

export async function followSociety(
  slug: string,
  following: boolean,
  signal?: AbortSignal,
): Promise<FollowSocietyResponse> {
  return request<FollowSocietyResponse>(
    `/api/societies/${encodeURIComponent(slug)}/follow`,
    { method: "PUT", body: { following }, signal },
  );
}

export async function claimSociety(
  slug: string,
  message: string,
  signal?: AbortSignal,
): Promise<SocietyClaimResponse["claim"]> {
  const response = await request<SocietyClaimResponse>(
    `/api/societies/${encodeURIComponent(slug)}/claims`,
    { method: "POST", body: { message }, signal },
  );
  return response.claim;
}

export async function createTopic(
  input: CreateTopicInput,
  signal?: AbortSignal,
): Promise<CreateTopicResponse> {
  return request<CreateTopicResponse>("/api/forum/topics", {
    method: "POST",
    body: input,
    signal,
  });
}

export async function getTopic(
  id: string,
  signal?: AbortSignal,
): Promise<TopicDetailResponse> {
  return request<TopicDetailResponse>(
    `/api/forum/topics/${encodeURIComponent(id)}`,
    { signal },
  );
}

export async function deleteTopic(id: string): Promise<void> {
  await request<void>(`/api/forum/topics/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function createComment(
  topicId: string,
  input: CreateCommentInput,
  signal?: AbortSignal,
): Promise<Comment> {
  const response = await request<CommentResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/comments`,
    { method: "POST", body: input, signal },
  );
  return response.comment;
}

export async function deleteComment(id: string): Promise<void> {
  await request<void>(`/api/forum/comments/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function addReaction(
  topicId: string,
  emoji: string,
): Promise<ReactionSummary[]> {
  const response = await request<ReactionsResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/reactions/${encodeURIComponent(emoji)}`,
    { method: "PUT" },
  );
  return response.reactions;
}

export async function removeReaction(
  topicId: string,
  emoji: string,
): Promise<ReactionSummary[]> {
  const response = await request<ReactionsResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/reactions/${encodeURIComponent(emoji)}`,
    { method: "DELETE" },
  );
  return response.reactions;
}

export interface LocationSession {
  id: string;
  started_at: string;
  expires_at: string;
  last_heartbeat_at: string | null;
}

export interface LocationHeartbeatInput {
  session_id: string;
  latitude: number;
  longitude: number;
  accuracy_m: number;
  captured_at: string;
}

export interface LocationPreference {
  user_id: string;
  heatmap_opt_in: boolean;
  global_map_opt_in: boolean;
  updated_at: string;
}

export interface LocationPreferenceUpdate {
  heatmap_opt_in?: boolean;
  global_map_opt_in?: boolean;
}

export interface CampusMapTile {
  tile_x: number;
  tile_z: number;
  count: number;
}

export interface LocationStatusResponse {
  preferences: LocationPreference | null;
  active_session: LocationSession | null;
  has_fresh_location: boolean;
}

export async function getCampusMapCounts(
  signal?: AbortSignal,
): Promise<CampusMapTile[]> {
  const response = await request<{ tiles: CampusMapTile[] }>(
    "/api/location/map-counts",
    { signal },
  );
  return response.tiles;
}

export async function getVenueClashes(
  params: VenueClashParams,
  signal?: AbortSignal,
): Promise<VenueClashesResponse> {
  const search = new URLSearchParams();
  search.set("starts_at", params.starts_at);
  search.set("ends_at", params.ends_at);
  search.set("lat", String(params.lat));
  search.set("lng", String(params.lng));
  const locationName = params.location_name?.trim();
  if (locationName) search.set("location_name", locationName);
  if (params.exclude_id) search.set("exclude_id", params.exclude_id);
  return request<VenueClashesResponse>(
    `/api/events/venue-clashes?${search.toString()}`,
    { signal },
  );
}

export async function startLocationSession(
  durationMinutes = 30,
): Promise<LocationSession> {
  const response = await request<{ session: LocationSession }>(
    "/api/location/sessions",
    {
      method: "POST",
      body: { duration_minutes: durationMinutes },
    },
  );
  return response.session;
}

export async function sendLocationHeartbeat(
  input: LocationHeartbeatInput,
): Promise<{ status: string; captured_at: string; expires_at: string }> {
  return request("/api/location/heartbeat", {
    method: "PUT",
    body: input,
  });
}

export async function stopLocationSession(sessionId: string): Promise<void> {
  await request<void>(
    "/api/location/sessions/" + encodeURIComponent(sessionId),
    { method: "DELETE" },
  );
}

export async function updateLocationPreferences(
  updates: LocationPreferenceUpdate,
): Promise<LocationPreference> {
  const response = await request<{ preferences: LocationPreference }>(
    "/api/location/preferences",
    {
      method: "PUT",
      body: updates,
    },
  );
  return response.preferences;
}

export async function getLocationStatus(
  signal?: AbortSignal,
): Promise<LocationStatusResponse> {
  return request<LocationStatusResponse>("/api/location/me", { signal });
}

export async function createAdminSession(
  password: string,
  signal?: AbortSignal,
): Promise<{ token: string; expires_at: string }> {
  const response = await request<AdminSessionResponse>("/api/admin/session", {
    method: "POST",
    body: { password },
    signal,
  });
  return response.admin_session;
}

export async function listAdminUsers(
  adminToken: string,
  params: AdminUsersParams = {},
  signal?: AbortSignal,
): Promise<AdminUsersResponse> {
  const search = new URLSearchParams();
  if (params.limit !== undefined) search.set("limit", String(params.limit));
  if (params.offset !== undefined) search.set("offset", String(params.offset));
  const q = params.q?.trim();
  if (q) search.set("q", q);
  const query = search.toString();
  return request<AdminUsersResponse>(
    `/api/admin/users${query.length > 0 ? `?${query}` : ""}`,
    { adminToken, signal },
  );
}

export async function updateAdminUser(
  adminToken: string,
  userId: string,
  patch: UpdateAdminUserInput,
): Promise<AdminUser> {
  const response = await request<AdminUserResponse>(
    `/api/admin/users/${encodeURIComponent(userId)}`,
    { method: "PATCH", body: patch, adminToken },
  );
  return response.user;
}

export async function listAdminSocieties(
  adminToken: string,
  params: AdminSocietiesParams = {},
  signal?: AbortSignal,
): Promise<SocietiesResponse> {
  const search = new URLSearchParams();
  if (params.limit !== undefined) search.set("limit", String(params.limit));
  if (params.offset !== undefined) search.set("offset", String(params.offset));
  const q = params.q?.trim();
  if (q) search.set("q", q);
  const query = search.toString();
  return request<SocietiesResponse>(
    `/api/admin/societies${query.length > 0 ? `?${query}` : ""}`,
    { adminToken, signal },
  );
}

export async function createAdminSociety(
  adminToken: string,
  input: CreateAdminSocietyInput,
): Promise<Society> {
  const response = await request<AdminSocietyResponse>("/api/admin/societies", {
    method: "POST",
    body: input,
    adminToken,
  });
  return response.society;
}

export async function updateAdminSociety(
  adminToken: string,
  societyId: string,
  patch: AdminSocietyInput,
): Promise<Society> {
  const response = await request<AdminSocietyResponse>(
    `/api/admin/societies/${encodeURIComponent(societyId)}`,
    { method: "PATCH", body: patch, adminToken },
  );
  return response.society;
}

export async function listAdminSocietyClaims(
  adminToken: string,
  params: AdminSocietyClaimsParams = {},
  signal?: AbortSignal,
): Promise<AdminSocietyClaimsResponse> {
  const search = new URLSearchParams();
  if (params.status) search.set("status", params.status);
  if (params.limit !== undefined) search.set("limit", String(params.limit));
  if (params.offset !== undefined) search.set("offset", String(params.offset));
  const query = search.toString();
  return request<AdminSocietyClaimsResponse>(
    `/api/admin/society-claims${query.length > 0 ? `?${query}` : ""}`,
    { adminToken, signal },
  );
}

export async function decideAdminSocietyClaim(
  adminToken: string,
  claimId: string,
  input: AdminSocietyClaimDecisionInput,
): Promise<AdminSocietyClaimResponse["claim"]> {
  const response = await request<AdminSocietyClaimResponse>(
    `/api/admin/society-claims/${encodeURIComponent(claimId)}`,
    { method: "PATCH", body: input, adminToken },
  );
  return response.claim;
}

export async function listAdminEvents(
  adminToken: string,
  params: AdminEventsParams = {},
  signal?: AbortSignal,
): Promise<AdminEventsResponse> {
  const search = new URLSearchParams();
  if (params.view) search.set("view", params.view);
  if (params.limit !== undefined) search.set("limit", String(params.limit));
  if (params.offset !== undefined) search.set("offset", String(params.offset));
  const query = search.toString();
  return request<AdminEventsResponse>(
    `/api/admin/events${query.length > 0 ? `?${query}` : ""}`,
    { adminToken, signal },
  );
}

export async function updateAdminEvent(
  adminToken: string,
  eventId: string,
  patch: UpdateAdminEventInput,
): Promise<AdminEvent> {
  const response = await request<AdminEventResponse>(
    `/api/admin/events/${encodeURIComponent(eventId)}`,
    { method: "PATCH", body: patch, adminToken },
  );
  return response.topic;
}

/* --------------------------------------------------------------------------
   Wave 2 — saves, notifications, media, check-in, feedback, co-hosts,
   society analytics and downloads
   -------------------------------------------------------------------------- */

export async function setEventSave(
  topicId: string,
  saved: boolean,
): Promise<{ saved: boolean; save_count: number }> {
  return request<{ saved: boolean; save_count: number }>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/save`,
    { method: "PUT", body: { saved } },
  );
}

export async function getSavedEvents(
  params: PageParams = {},
  signal?: AbortSignal,
): Promise<TopicsResponse> {
  return request<TopicsResponse>(`/api/me/saved-events${pageQuery(params)}`, {
    signal,
  });
}

export async function getNotifications(
  params: PageParams = {},
  signal?: AbortSignal,
): Promise<NotificationsResponse> {
  return request<NotificationsResponse>(
    `/api/me/notifications${pageQuery(params)}`,
    { signal },
  );
}

export async function markNotificationsRead(input: {
  ids?: string[];
  all?: boolean;
}): Promise<{ unread_count: number }> {
  return request<{ unread_count: number }>("/api/me/notifications/read", {
    method: "POST",
    body: input,
  });
}

export async function uploadTopicMedia(
  topicId: string,
  file: File,
  isCover = false,
): Promise<EventMedia> {
  const form = new FormData();
  form.append("file", file);
  form.append("is_cover", isCover ? "true" : "false");
  const response = await request<MediaResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/media`,
    { method: "POST", body: form },
  );
  return response.media;
}

export async function updateTopicMedia(
  topicId: string,
  mediaId: string,
  isCover: boolean,
): Promise<EventMedia> {
  const response = await request<MediaResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/media/${encodeURIComponent(mediaId)}`,
    { method: "PATCH", body: { is_cover: isCover } },
  );
  return response.media;
}

export async function deleteTopicMedia(
  topicId: string,
  mediaId: string,
): Promise<void> {
  await request<void>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/media/${encodeURIComponent(mediaId)}`,
    { method: "DELETE" },
  );
}

function checkinCodeFrom(response: CheckinCodeResponse): string | null {
  const code = response.checkin_code?.code;
  return typeof code === "string" && code.length > 0 ? code : null;
}

export async function getCheckinCode(topicId: string): Promise<string | null> {
  const response = await request<CheckinCodeResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/checkin-code`,
  );
  return checkinCodeFrom(response);
}

export async function rotateCheckinCode(topicId: string): Promise<string | null> {
  const response = await request<CheckinCodeResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/checkin-code`,
    { method: "POST" },
  );
  return checkinCodeFrom(response);
}

export async function checkInToEvent(
  topicId: string,
  code: string,
): Promise<CheckinResponse["checkin"]> {
  const response = await request<CheckinResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/checkin`,
    { method: "POST", body: { code } },
  );
  return response.checkin;
}

export async function submitEventFeedback(
  topicId: string,
  input: { rating: number; comment?: string | null },
): Promise<FeedbackResponse> {
  return request<FeedbackResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/feedback`,
    { method: "PUT", body: input },
  );
}

export async function getEventFeedback(
  topicId: string,
): Promise<FeedbackListResponse> {
  return request<FeedbackListResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/feedback`,
  );
}

export async function addCohost(
  topicId: string,
  societySlug: string,
): Promise<SocietyRef[]> {
  const response = await request<CoHostsResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/cohosts`,
    { method: "POST", body: { society_slug: societySlug } },
  );
  return response.cohosts;
}

export async function removeCohost(
  topicId: string,
  slug: string,
): Promise<SocietyRef[]> {
  const response = await request<CoHostsResponse>(
    `/api/forum/topics/${encodeURIComponent(topicId)}/cohosts/${encodeURIComponent(slug)}`,
    { method: "DELETE" },
  );
  return response.cohosts;
}

export async function getSocietyAnalytics(
  slug: string,
  signal?: AbortSignal,
): Promise<SocietyAnalytics> {
  const response = await request<SocietyAnalyticsResponse>(
    `/api/societies/${encodeURIComponent(slug)}/analytics`,
    { signal },
  );
  return response.analytics;
}

function sanitizeDownloadFilename(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/^\.+/, "")
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function downloadFilenameFromDisposition(
  header: string | null,
  fallback: string,
): string {
  if (!header) return fallback;
  const utf8Match = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header);
  const plainMatch = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  const raw = utf8Match?.[1] ?? plainMatch?.[1] ?? "";
  if (!raw) return fallback;
  try {
    return sanitizeDownloadFilename(decodeURIComponent(raw.trim()), fallback);
  } catch {
    return sanitizeDownloadFilename(raw.trim(), fallback);
  }
}

/** Authenticated file download; hands the blob to the browser and returns the filename. */
async function downloadAuthenticatedFile(
  path: string,
  accept: string,
  fallbackFilename: string,
): Promise<string> {
  const headers: Record<string, string> = {
    Accept: accept,
    ...(await getAuthorizationHeaders()),
  };
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      0,
      "network_error",
      "Could not reach the server. Check your connection and try again.",
    );
  }
  if (!response.ok) {
    const raw = await response.text().catch(() => "");
    let envelope: Partial<ApiErrorEnvelope> | null = null;
    if (raw.length > 0) {
      try {
        envelope = JSON.parse(raw) as Partial<ApiErrorEnvelope>;
      } catch {
        envelope = null;
      }
    }
    const code =
      typeof envelope?.error?.code === "string" && envelope.error.code.length > 0
        ? envelope.error.code
        : `http_${response.status}`;
    const message =
      typeof envelope?.error?.message === "string" &&
      envelope.error.message.length > 0
        ? envelope.error.message
        : fallbackMessage(response.status);
    throw new ApiError(response.status, code, message);
  }
  const blob = await response.blob();
  const filename = downloadFilenameFromDisposition(
    response.headers.get("Content-Disposition"),
    fallbackFilename,
  );
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return filename;
}

export async function downloadSocietyAnalyticsCsv(
  slug: string,
): Promise<string> {
  return downloadAuthenticatedFile(
    `/api/societies/${encodeURIComponent(slug)}/analytics.csv`,
    "text/csv",
    `${slug}-analytics.csv`,
  );
}

export async function downloadSocietyIcs(slug: string): Promise<string> {
  return downloadAuthenticatedFile(
    `/api/societies/${encodeURIComponent(slug)}/calendar.ics`,
    "text/calendar",
    `${slug}.ics`,
  );
}
