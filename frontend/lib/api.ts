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
  Comment,
  CommentResponse,
  CreateAdminSocietyInput,
  CreateCommentInput,
  CreateTopicInput,
  FollowSocietyResponse,
  HealthResponse,
  PageParams,
  ReactedTopicsResponse,
  ReactionSummary,
  ReactionsResponse,
  RsvpResponse,
  RsvpStatus,
  RsvpSummary,
  SocietyClaimResponse,
  SocietyDetailResponse,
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
} from "@/lib/types";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000").replace(
  /\/+$/,
  "",
);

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

  let payload: string | undefined;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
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
      `${API_URL}/api/forum/topics/${encodeURIComponent(topicId)}/calendar.ics`,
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
): Promise<Topic> {
  const response = await request<TopicResponse>("/api/forum/topics", {
    method: "POST",
    body: input,
    signal,
  });
  return response.topic;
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
