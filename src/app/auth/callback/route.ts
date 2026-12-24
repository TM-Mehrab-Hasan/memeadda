import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {
  ensureUserDriveFolder,
  isGoogleDriveConfigured,
} from "@/lib/storage/google-drive";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") ?? "/";

  const supabase = await createClient();
  let authenticated = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      authenticated = true;
    } else {
      // Often happens if user confirmed email on a different device/browser than where they signed up
      return NextResponse.redirect(`${origin}/auth?confirmed=1`);
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (!error) {
      authenticated = true;
    } else {
      return NextResponse.redirect(
        `${origin}/auth?error=${encodeURIComponent(error.message)}`
      );
    }
  }

  if (authenticated) {
    // Automatically ensure the user's personal storage folder exists on first login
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
        // Non-blocking fallback
      }
    }

    return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/auth`);
}
