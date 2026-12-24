import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  ensureUserDriveFolder,
  isGoogleDriveConfigured,
} from "@/lib/storage/google-drive";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Automatically create MemeAdda/<username> folder in Google Drive on first Google signup/login
      if (isGoogleDriveConfigured()) {
        try {
          const {
            data: { user },
          } = await supabase.auth.getUser();
          if (user) {
            const { data: profile } = await supabase
              .from("profiles")
              .select("username, drive_folder_id")
              .eq("id", user.id)
              .maybeSingle();

            if (profile && !profile.drive_folder_id && profile.username) {
              const folderId = await ensureUserDriveFolder(profile.username);
              await supabase
                .from("profiles")
                .update({ drive_folder_id: folderId })
                .eq("id", user.id);
            }
          }
        } catch {
          // Non-blocking: AuthProvider and upload/init will retry if Drive was briefly unavailable
        }
      }

      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/auth`);
}
