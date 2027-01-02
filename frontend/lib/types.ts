export interface User {
  id: string;
  email: string | null;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  is_verified: boolean;
  reputation: number;
  created_at: string;
}

export interface Author {
  id: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean;
}

export interface Location {
  name: string;
  lat: number;
  lng: number;
  place_id: string | null;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
}

export type TopicStatus =
  | "draft"
  | "published"
  | "cancelled"
  | "rescheduled"
  | "completed";

export type TopicView = "upcoming" | "past" | "all";

export type RsvpStatus = "going" | "interested" | "not_going";

export interface RsvpSummary {
  going_count: number;
  interested_count: number;
  waitlisted_count: number;
  my_status: RsvpStatus | null;
  my_waitlisted: boolean;
}

export interface TopicPermissions {
  can_edit: boolean;
  can_delete: boolean;
  can_view_attendees: boolean;
}

export interface SocietyRef {
  id: string;
  name: string;
  slug: string;
  verified: boolean;
}

export interface EventMedia {
  id: string;
  url: string | null;
  is_cover: boolean;
  position: number;
  created_at: string | null;
}

export interface FeedbackSummary {
  average_rating: number | null;
  rating_count: number;
}

export interface MyFeedback {
  rating: number;
  comment: string | null;
  updated_at: string | null;
}

export interface TopicSeriesRef {
  id: string;
  index: number;
}

export interface Topic {
  id: string;
  event_name: string;
  description: string;
  host: string;
  society: string;
  location: Location;
  author: Author;
  created_at: string;
  comment_count: number;
  reaction_count: number;
  reactions: ReactionSummary[];
  my_reactions: string[];
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  timezone: string;
  status: TopicStatus;
  cancelled_reason: string | null;
  rescheduled_from: string | null;
  pinned_update: string | null;
  capacity: number | null;
  waitlist_enabled: boolean;
  society_ref: SocietyRef | null;
  rsvp: RsvpSummary;
  permissions: TopicPermissions;
  cover_image_url: string | null;
  media: EventMedia[];
  saved_by_me: boolean;
  save_count: number;
  cohosts: SocietyRef[];
  checked_in: boolean;
  checkin_count: number;
  feedback_summary: FeedbackSummary;
  my_feedback: MyFeedback | null;
  series: TopicSeriesRef | null;
}

export interface Comment {
  id: string;
  topic_id: string;
  body: string;
  author: Author;
  created_at: string;
}

export type ReactedTopic = Topic & { reacted_at: string };

export interface HealthResponse {
  status: string;
}

export interface UserResponse {
  user: User;
}

export interface UpdateMeInput {
  display_name?: string;
  avatar_url?: string | null;
  bio?: string | null;
}

export interface PageParams {
  limit?: number;
  offset?: number;
}

export interface TopicsResponse {
  items: Topic[];
  total: number;
}

export interface VenueClash {
  id: string;
  event_name: string;
  starts_at: string;
  ends_at: string;
  timezone: string;
  status: "published" | "rescheduled";
  location: Location;
}

export interface VenueClashesResponse {
  clashes: VenueClash[];
}

export interface VenueClashParams {
  starts_at: string;
  ends_at: string;
  lat: number;
  lng: number;
  location_name?: string;
  exclude_id?: string;
}

export interface TopicsParams extends PageParams {
  view?: TopicView;
}

export interface ReactedTopicsResponse {
  items: ReactedTopic[];
  total: number;
}

export interface TopicResponse {
  topic: Topic;
}

export interface TopicDetailResponse {
  topic: Topic;
  comments: Comment[];
}

export interface CommentResponse {
  comment: Comment;
}

export interface ReactionsResponse {
  reactions: ReactionSummary[];
}

export interface CreateTopicInput {
  event_name: string;
  description: string;
  host: string;
  society: string;
  location: {
    name: string;
    lat: number;
    lng: number;
    place_id?: string;
  };
  starts_at: string;
  ends_at: string;
  all_day?: boolean;
  timezone?: string;
  status: "draft" | "published";
  society_id?: string;
  capacity?: number | null;
  waitlist_enabled?: boolean;
  recurrence?: {
    frequency: "weekly";
    count: number;
  } | null;
}

export interface CreateTopicResponse {
  topic: Topic;
  series: Topic[];
}

export interface SocietyAnalyticsEvent {
  id: string;
  event_name: string;
  starts_at: string;
  ends_at: string;
  status: TopicStatus;
  view_count: number;
  save_count: number;
  going_count: number;
  interested_count: number;
  waitlisted_count: number;
  checkin_count: number;
  attendance_rate: number | null;
  average_rating: number | null;
  rating_count: number;
}

export interface SocietyAnalytics {
  society_id: string;
  followers_total: number;
  followers_last_30_days: number;
  events_total: number;
  events_upcoming: number;
  events_past: number;
  view_count: number;
  save_count: number;
  going_count: number;
  interested_count: number;
  checkin_count: number;
  attendance_rate: number | null;
  average_rating: number | null;
  rating_count: number;
  events: SocietyAnalyticsEvent[];
}

export interface SocietyAnalyticsResponse {
  analytics: SocietyAnalytics;
}

export interface UpdateTopicInput {
  event_name?: string;
  description?: string;
  host?: string;
  society?: string;
  location?: Location;
  starts_at?: string;
  ends_at?: string;
  all_day?: boolean;
  timezone?: string;
  capacity?: number | null;
  waitlist_enabled?: boolean;
  pinned_update?: string | null;
  status?: "published" | "cancelled" | "completed";
  cancelled_reason?: string | null;
}

export interface RsvpResponse {
  rsvp: RsvpSummary;
}

export interface Attendee {
  user: {
    id: string;
    display_name: string;
    avatar_url: string | null;
    is_verified: boolean;
  };
  status: RsvpStatus;
  waitlisted: boolean;
  created_at: string;
  checked_in: boolean;
  checked_in_at: string | null;
}

export interface AttendeesResponse {
  items: Attendee[];
  total: number;
}

export interface AppNotification {
  id: string;
  kind:
    | "society_new_event"
    | "event_rescheduled"
    | "event_cancelled"
    | "event_reminder";
  topic_id: string | null;
  society_id: string | null;
  event_name: string | null;
  society_name: string | null;
  society_slug: string | null;
  starts_at: string | null;
  created_at: string;
  read_at: string | null;
}

export interface NotificationsResponse {
  items: AppNotification[];
  total: number;
  unread_count: number;
}

export interface CheckinCodeResponse {
  checkin_code: { code: string | null };
}

export interface CheckinResponse {
  checkin: { checked_in_at: string | null; already_checked_in: boolean };
}

export interface FeedbackResponse {
  feedback: {
    rating: number;
    comment: string | null;
    updated_at: string | null;
  };
  feedback_summary: FeedbackSummary;
}

export interface FeedbackListItem {
  user: Author;
  rating: number;
  comment: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface FeedbackListResponse {
  items: FeedbackListItem[];
  total: number;
}

export interface MediaResponse {
  media: EventMedia;
}

export interface CoHostsResponse {
  cohosts: SocietyRef[];
}

export type SocietyMembershipRole = "owner" | "editor" | "viewer";

export type SocietyClaimStatus = "pending" | "approved" | "rejected";

export interface Society {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  contact_email: string | null;
  website_url: string | null;
  instagram_url: string | null;
  linkedin_url: string | null;
  verified: boolean;
  verified_at: string | null;
  follower_count: number;
  following: boolean;
  membership_role: SocietyMembershipRole | null;
  my_claim_status: SocietyClaimStatus | null;
  created_at: string;
}

export interface SocietiesResponse {
  items: Society[];
  total: number;
}

export interface SocietyDetailResponse {
  society: Society;
  upcoming_events: Topic[];
  past_events: Topic[];
}

export interface FollowSocietyResponse {
  following: boolean;
  follower_count: number;
}

export interface SocietyClaim {
  id: string;
  society_id: string;
  user_id: string;
  message: string;
  status: SocietyClaimStatus;
  created_at: string;
}

export interface SocietyClaimResponse {
  claim: SocietyClaim;
}

export interface CreateCommentInput {
  body: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
  };
}

export interface AdminUser {
  id: string;
  email: string | null;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  is_verified: boolean;
  reputation: number;
  created_at: string;
  updated_at: string;
}

export interface AdminSessionResponse {
  admin_session: {
    token: string;
    expires_at: string;
  };
}

export interface AdminUsersResponse {
  items: AdminUser[];
  total: number;
}

export interface AdminUserResponse {
  user: AdminUser;
}

export interface AdminUsersParams {
  limit?: number;
  offset?: number;
  q?: string;
}

export interface UpdateAdminUserInput {
  display_name?: string;
  avatar_url?: string | null;
  bio?: string | null;
  is_verified?: boolean;
  reputation?: number;
}

export interface AdminSocietiesParams extends PageParams {
  q?: string;
}

export interface AdminSocietyInput {
  name?: string;
  slug?: string;
  description?: string | null;
  logo_url?: string | null;
  contact_email?: string | null;
  website_url?: string | null;
  instagram_url?: string | null;
  linkedin_url?: string | null;
  verified?: boolean;
}

export interface CreateAdminSocietyInput extends AdminSocietyInput {
  name: string;
}

export type UpdateAdminSocietyInput = AdminSocietyInput;

export interface AdminSocietyResponse {
  society: Society;
}

export interface AdminSocietyClaim {
  id: string;
  society_id: string;
  society_name?: string | null;
  society_slug?: string | null;
  user_id: string;
  user_display_name?: string | null;
  message: string;
  status: SocietyClaimStatus;
  role?: SocietyMembershipRole | null;
  created_at: string;
  decided_at?: string | null;
  decided_by?: string | null;
}

export interface AdminSocietyClaimsParams extends PageParams {
  status?: SocietyClaimStatus;
}

export interface AdminSocietyClaimsResponse {
  items: AdminSocietyClaim[];
  total: number;
}

export interface AdminSocietyClaimResponse {
  claim: AdminSocietyClaim;
}

export interface AdminSocietyClaimDecisionInput {
  decision: "approved" | "rejected";
  role?: SocietyMembershipRole;
}

export interface AdminEvent {
  id: string;
  event_name: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  timezone: string;
  status: TopicStatus;
  cancelled_reason: string | null;
  rescheduled_from: string | null;
  pinned_update: string | null;
  society: string;
  society_ref: SocietyRef | null;
  author: {
    id: string | null;
    display_name: string | null;
  };
  capacity: number | null;
  waitlist_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminEventResponse {
  topic: AdminEvent;
}

export interface AdminEventsParams extends PageParams {
  view?: TopicView;
}

export interface AdminEventsResponse {
  items: AdminEvent[];
  total: number;
}

export interface UpdateAdminEventInput {
  status?: TopicStatus;
  starts_at?: string;
  ends_at?: string;
  all_day?: boolean;
  timezone?: string;
  cancelled_reason?: string | null;
  pinned_update?: string | null;
  capacity?: number | null;
  waitlist_enabled?: boolean;
}
