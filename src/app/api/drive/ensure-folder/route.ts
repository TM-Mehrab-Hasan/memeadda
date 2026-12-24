import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  ensureUserDriveFolder,
  isGoogleDriveConfigured,
} from "@/lib/storage/google-drive";

export async function POST() {
  try {
    if (!isGoogleDriveConfigured()) {
      return NextResponse.json({ ok: false, skipped: true });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile, error: profErr } = await supabase
      .from("profiles")
      .select("id, username, drive_folder_id")
      .eq("id", user.id)
      .single();

    if (profErr || !profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    if (profile.drive_folder_id) {
      return NextResponse.json({
        ok: true,
        folderId: profile.drive_folder_id,
        username: profile.username,
      });
    }

    const folderId = await ensureUserDriveFolder(profile.username);

    await supabase
      .from("profiles")
      .update({ drive_folder_id: folderId })
      .eq("id", user.id);

    return NextResponse.json({
      ok: true,
      folderId,
      username: profile.username,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to ensure Drive folder";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
