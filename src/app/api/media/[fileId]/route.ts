import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  fetchDriveFileStream,
  isGoogleDriveConfigured,
} from "@/lib/storage/google-drive";

export async function GET(
  request: Request,
  context: { params: Promise<{ fileId: string }> }
) {
  try {
    if (!isGoogleDriveConfigured()) {
      return NextResponse.json({ error: "Media storage not configured" }, { status: 503 });
    }

    const { fileId } = await context.params;
    if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
      return NextResponse.json({ error: "Invalid file ID" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let allowed = false;

    // RLS on posts already enforces: public -> anyone, private -> author only, group -> group members only
    const { data: accessiblePost } = await supabase
      .from("posts")
      .select("id")
      .eq("drive_file_id", fileId)
      .limit(1)
      .maybeSingle();

    if (accessiblePost) {
      allowed = true;
    }

    // Also allow if the file belongs to a chat message the current user can read via RLS
    if (!allowed && user) {
      const { data: accessibleMsg } = await supabase
        .from("messages")
        .select("id")
        .eq("drive_file_id", fileId)
        .limit(1)
        .maybeSingle();

      if (accessibleMsg) {
        allowed = true;
      }
    }

    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const range = request.headers.get("range");
    const driveRes = await fetchDriveFileStream(fileId, range);

    if (!driveRes.ok && driveRes.status !== 206) {
      return NextResponse.json({ error: "Media not found" }, { status: driveRes.status });
    }

    const headers = new Headers();
    const contentType = driveRes.headers.get("content-type") || "application/octet-stream";
    headers.set("Content-Type", contentType);
    headers.set("Cache-Control", "private, max-age=3600");
    headers.set("Accept-Ranges", "bytes");

    const contentLength = driveRes.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);

    const contentRange = driveRes.headers.get("content-range");
    if (contentRange) headers.set("Content-Range", contentRange);

    return new NextResponse(driveRes.body, {
      status: driveRes.status,
      headers,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Media proxy error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
