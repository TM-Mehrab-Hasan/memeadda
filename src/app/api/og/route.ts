import { NextResponse } from "next/server";

function isPrivateHost(hostname: string) {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower.endsWith(".local") ||
    lower.startsWith("10.") ||
    lower.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)
  ) {
    return true;
  }
  return false;
}

function extractMeta(html: string, property: string): string | null {
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${property}["'][^>]+content=["']([^"']+)["']`,
      "i"
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${property}["']`,
      "i"
    ),
  ];
  for (const regex of patterns) {
    const match = html.match(regex);
    if (match?.[1]) {
      return match[1]
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .trim();
    }
  }
  return null;
}

function detectPlatformName(hostname: string): string {
  const h = hostname.replace(/^www\./, "").toLowerCase();
  if (h.includes("instagram.com")) return "Instagram";
  if (h.includes("facebook.com") || h.includes("fb.watch") || h.includes("fb.com"))
    return "Facebook";
  if (h.includes("youtube.com") || h.includes("youtu.be")) return "YouTube";
  if (h.includes("tiktok.com")) return "TikTok";
  if (h.includes("twitter.com") || h.includes("x.com")) return "X";
  if (h.includes("reddit.com")) return "Reddit";
  return h;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { url?: string };
    if (!body.url) {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    let parsed: URL;
    try {
      parsed = new URL(body.url.trim());
    } catch {
      return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return NextResponse.json({ error: "Only HTTP(S) URLs supported" }, { status: 400 });
    }

    if (isPrivateHost(parsed.hostname)) {
      return NextResponse.json({ error: "URL host not allowed" }, { status: 400 });
    }

    const fallbackSite = detectPlatformName(parsed.hostname);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(parsed.toString(), {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; MemeAddaBot/1.0; +https://memeadda.vercel.app)",
          Accept: "text/html,application/xhtml+xml",
        },
        redirect: "follow",
      });

      clearTimeout(timeout);

      if (!res.ok) {
        return NextResponse.json({
          og_title: `${fallbackSite} Post`,
          og_description: parsed.toString(),
          og_image: null,
          og_site_name: fallbackSite,
        });
      }

      const html = (await res.text()).slice(0, 150_000);
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);

      const ogTitle =
        extractMeta(html, "og:title") ||
        extractMeta(html, "twitter:title") ||
        titleMatch?.[1]?.trim() ||
        `${fallbackSite} Post`;

      const ogDescription =
        extractMeta(html, "og:description") ||
        extractMeta(html, "twitter:description") ||
        extractMeta(html, "description") ||
        null;

      const ogImage =
        extractMeta(html, "og:image") || extractMeta(html, "twitter:image") || null;

      const ogSiteName = extractMeta(html, "og:site_name") || fallbackSite;

      return NextResponse.json({
        og_title: ogTitle.slice(0, 200),
        og_description: ogDescription ? ogDescription.slice(0, 300) : null,
        og_image: ogImage,
        og_site_name: ogSiteName,
      });
    } catch {
      return NextResponse.json({
        og_title: `${fallbackSite} Link`,
        og_description: parsed.toString(),
        og_image: null,
        og_site_name: fallbackSite,
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch link preview";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
