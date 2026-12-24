"use client";

import { useRouter } from "next/navigation";
import { MemeCard } from "@/components/MemeCard";
import type { PostWithDetails } from "@/types/database";

export function SingleMemeClient({ post }: { post: PostWithDetails }) {
  const router = useRouter();
  return (
    <MemeCard
      post={post}
      onUpdated={() => router.refresh()}
      onDeleted={() => router.push("/")}
    />
  );
}
