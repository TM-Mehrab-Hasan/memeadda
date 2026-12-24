import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  isGoogleDriveConfigured,
  setDriveFileVisibility,
} from "@/lib/storage/google-drive";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as { visibility?: "public" | "private" };
    if (body.visibility !== "public" && body.visibility !== "private") {
      return NextResponse.json({ error: "Invalid visibility" }, { status: 400 });
    }

    const { data: post, error: fetchErr } = await supabase
      .from("posts")
      .select("id, author_id, drive_file_id")
      .eq("id", id)
      .single();

    if (fetchErr || !post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (post.author_id !== user.id && profile?.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { error: updateErr } = await supabase
      .from("posts")
      .update({ visibility: body.visibility })
      .eq("id", id);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    if (post.drive_file_id && isGoogleDriveConfigured()) {
      await setDriveFileVisibility(post.drive_file_id, body.visibility === "public");
    }

    return NextResponse.json({ ok: true, visibility: body.visibility });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update visibility";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
