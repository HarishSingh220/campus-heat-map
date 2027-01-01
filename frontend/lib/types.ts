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
