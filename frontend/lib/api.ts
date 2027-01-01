import { supabase } from "@/lib/supabase";
import type {
  AdminSessionResponse,
  AdminUser,
  AdminUserResponse,
  AdminUsersParams,
  AdminUsersResponse,
  ApiErrorEnvelope,
  Comment,
  CommentResponse,
  CreateCommentInput,
  CreateTopicInput,
  HealthResponse,
  PageParams,
  ReactedTopicsResponse,
  ReactionSummary,
  ReactionsResponse,
  Topic,
  TopicDetailResponse,
  TopicResponse,
  TopicsResponse,
  UpdateAdminUserInput,
  UpdateMeInput,
  User,
  UserResponse,
} from "@/lib/types";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === "development" ? "http://localhost:5000" : "")
).replace(/\/+$/, "");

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
  params: PageParams = {},
  signal?: AbortSignal,
): Promise<TopicsResponse> {
  return request<TopicsResponse>(`/api/forum/topics${pageQuery(params)}`, {
    signal,
  });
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
