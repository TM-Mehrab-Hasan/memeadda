export type PostType = "image" | "video" | "link";
export type PostVisibility = "public" | "private" | "group";
export type UserRole = "admin" | "member";

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  role: UserRole;
  is_member: boolean;
  drive_folder_id: string | null;
  created_at: string;
}

export interface Group {
  id: string;
  name: string;
  description: string;
  created_by: string;
  created_at: string;
}

export interface GroupMember {
  group_id: string;
  user_id: string;
  role: "owner" | "member";
  joined_at: string;
  profile?: Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> | null;
}

export interface MemePartner {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted" | "declined";
  created_at: string;
  requester?: Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> | null;
  addressee?: Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> | null;
}

export interface MessageRequest {
  id: string;
  sender_id: string;
  recipient_id: string;
  preview_text: string;
  status: "pending" | "accepted" | "declined";
  created_at: string;
  sender?: Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> | null;
}

export type NotificationType =
  | "reaction"
  | "comment"
  | "partner_request"
  | "partner_accepted"
  | "message_request"
  | "group_added";

export interface NotificationItem {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: NotificationType;
  post_id: string | null;
  group_id: string | null;
  message: string;
  is_read: boolean;
  created_at: string;
  actor?: Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> | null;
}

export interface Reaction {
  id: string;
  post_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface CommentWithAuthor {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
  author: Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> | null;
}

export interface PostWithDetails {
  id: string;
  author_id: string;
  type: PostType;
  visibility: PostVisibility;
  group_id: string | null;
  caption: string;
  drive_file_id: string | null;
  mime_type: string | null;
  external_url: string | null;
  og_title: string | null;
  og_description: string | null;
  og_image: string | null;
  og_site_name: string | null;
  tags: string[];
  is_nsfw: boolean;
  created_at: string;
  author: Pick<Profile, "id" | "username" | "display_name" | "avatar_url" | "role"> | null;
  group?: Pick<Group, "id" | "name"> | null;
  reactions: Reaction[];
  comments_count: number;
  is_bookmarked?: boolean;
}

export interface Conversation {
  id: string;
  type: "group" | "dm";
  name: string | null;
  group_id: string | null;
  created_at: string;
}

export interface MessageWithSender {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  reply_to_id: string | null;
  shared_post_id: string | null;
  drive_file_id: string | null;
  mime_type: string | null;
  created_at: string;
  sender: Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> | null;
  shared_post?: Pick<
    PostWithDetails,
    | "id"
    | "type"
    | "visibility"
    | "caption"
    | "drive_file_id"
    | "mime_type"
    | "external_url"
    | "og_title"
    | "og_image"
    | "og_site_name"
  > | null;
}

export const MAIN_GROUP_CHAT_ID = "00000000-0000-0000-0000-000000000001";
export const REACTION_EMOJIS = ["😂", "💀", "🔥", "❤️", "😮"] as const;
