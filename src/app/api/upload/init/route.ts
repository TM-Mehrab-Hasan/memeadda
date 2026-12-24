import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  createResumableUploadSession,
  ensureUserDriveFolder,
  isGoogleDriveConfigured,
} from "@/lib/storage/google-drive";

const ALLOWED_PREFIXES = ["image/", "video/"];
const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 MB

export async function POST(request: Request) {
  try {
    if (!isGoogleDriveConfigured()) {
      return NextResponse.json(
        { error: "Google Drive storage is not configured yet. Check SETUP_GUIDE.md." },
        { status: 503 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("is_member, username, drive_folder_id")
      .eq("id", user.id)
      .single();

    if (!profile?.is_member) {
      return NextResponse.json({ error: "Group membership required" }, { status: 403 });
    }

    const body = (await request.json()) as {
      fileName?: string;
      mimeType?: string;
      fileSize?: number;
    };

    const mimeType = body.mimeType || "";
    if (!ALLOWED_PREFIXES.some((prefix) => mimeType.startsWith(prefix))) {
      return NextResponse.json(
        { error: "Only image and video files are allowed." },
        { status: 400 }
      );
    }

    if (body.fileSize && body.fileSize > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File exceeds the 100 MB upload limit." },
        { status: 400 }
      );
    }

    // Ensure the user's personal MemeAdda/<username> folder exists in Google Drive
    let userFolderId = profile.drive_folder_id;
    if (!userFolderId && profile.username) {
      userFolderId = await ensureUserDriveFolder(profile.username);
      await supabase
        .from("profiles")
        .update({ drive_folder_id: userFolderId })
        .eq("id", user.id);
    }

    const safeName = `${Date.now()}-${(body.fileName || "meme").replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const origin = request.headers.get("origin");

    const { uploadUrl } = await createResumableUploadSession({
      fileName: safeName,
      mimeType,
      fileSize: body.fileSize,
      origin,
      parentFolderId: userFolderId,
    });

    return NextResponse.json({ uploadUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload init failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
