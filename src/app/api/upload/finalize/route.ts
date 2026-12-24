import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  isGoogleDriveConfigured,
  setDriveFileVisibility,
} from "@/lib/storage/google-drive";

export async function POST(request: Request) {
  try {
    if (!isGoogleDriveConfigured()) {
      return NextResponse.json(
        { error: "Media storage is not configured." },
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
      .select("is_member")
      .eq("id", user.id)
      .single();

    if (!profile?.is_member) {
      return NextResponse.json({ error: "Group membership required" }, { status: 403 });
    }

    const body = (await request.json()) as {
      fileId?: string;
      visibility?: "public" | "private";
    };

    if (!body.fileId) {
      return NextResponse.json({ error: "Missing fileId" }, { status: 400 });
    }

    await setDriveFileVisibility(body.fileId, body.visibility === "public");

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to finalize upload";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
