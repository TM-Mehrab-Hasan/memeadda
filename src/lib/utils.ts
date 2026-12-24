import { formatDistanceToNow } from "date-fns";

export function timeAgo(dateString: string) {
  try {
    return formatDistanceToNow(new Date(dateString), { addSuffix: true });
  } catch {
    return "";
  }
}

export function getInitials(name?: string | null) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function extractYouTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) {
      return u.pathname.slice(1).split("/")[0] || null;
    }
    if (u.hostname.includes("youtube.com")) {
      if (u.pathname.startsWith("/shorts/")) {
        return u.pathname.split("/")[2] || null;
      }
      return u.searchParams.get("v");
    }
  } catch {
    return null;
  }
  return null;
}

export function getPostMediaUrl(
  fileId: string,
  visibility: "public" | "private",
  type: "image" | "video"
) {
  if (visibility === "public") {
    if (type === "image") {
      return `https://lh3.googleusercontent.com/d/${fileId}=w1400`;
    }
    return `https://drive.google.com/file/d/${fileId}/preview`;
  }
  return `/api/media/${fileId}`;
}

export function parseTags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,]+/)
        .map((t) => t.replace(/^#/, "").trim().toLowerCase())
        .filter((t) => t.length > 0 && t.length <= 24)
    )
  ).slice(0, 8);
}
