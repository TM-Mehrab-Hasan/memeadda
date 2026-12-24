import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SingleMemeClient } from "@/components/SingleMemeClient";
import { createClient, isSupabaseConfiguredServer } from "@/lib/supabase/server";
import { getPostMediaUrl } from "@/lib/utils";
import type { PostWithDetails } from "@/types/database";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  if (!isSupabaseConfiguredServer()) {
    return { title: "MemeAdda" };
  }
  const { id } = await params;
  const supabase = await createClient();
  const { data: post } = await supabase
    .from("posts")
    .select("caption, type, visibility, drive_file_id, og_title, og_image")
    .eq("id", id)
    .eq("visibility", "public")
    .maybeSingle();

  if (!post) {
    return { title: "Private Meme • MemeAdda" };
  }

  const title = post.caption || post.og_title || "Check out this meme on MemeAdda";
  const image =
    post.type === "image" && post.drive_file_id
      ? getPostMediaUrl(post.drive_file_id, "public", "image")
      : post.og_image || "/logo.jpg";

  return {
    title: `${title.slice(0, 60)} • MemeAdda`,
    openGraph: {
      title,
      images: [image],
    },
  };
}

export default async function SingleMemePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isSupabaseConfiguredServer()) {
    return (
      <AppShell>
        <div className="rounded-2xl border border-slate-800 bg-[#11192c] p-8 text-center text-sm text-slate-400">
          Supabase is not configured yet.
        </div>
      </AppShell>
    );
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("posts")
    .select(
      `*,
       author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, role),
       reactions(*),
       comments(count)`
    )
    .eq("id", id)
    .maybeSingle();

  if (!data) {
    return (
      <AppShell>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-10 text-center shadow-sm dark:shadow-none">
          <Lock className="mx-auto mb-3 h-8 w-8 text-indigo-500 dark:text-indigo-400" />
          <h1 className="text-base font-semibold text-slate-900 dark:text-white">
            This meme is Private or doesn&apos;t exist
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sign in with your MemeAdda Group Invite Code if this was shared privately.
          </p>
          <div className="mt-4 flex justify-center gap-3">
            <Link
              href="/auth"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Sign In
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Public Feed
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const row = data as unknown as Record<string, unknown>;
  const commentsRel = row.comments as Array<{ count: number }> | undefined;
  const post: PostWithDetails = {
    ...(row as unknown as PostWithDetails),
    reactions: (row.reactions as PostWithDetails["reactions"]) || [],
    comments_count: commentsRel?.[0]?.count ?? 0,
  };

  return (
    <AppShell>
      <div className="mb-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Feed
        </Link>
      </div>
      <SingleMemeClient post={post} />
    </AppShell>
  );
}
