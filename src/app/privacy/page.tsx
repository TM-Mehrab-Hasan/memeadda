import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-12 text-slate-800 dark:text-slate-200">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to MemeAdda
      </Link>
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-4">
        MemeAdda Privacy Policy
      </h1>
      <div className="space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        <p>
          MemeAdda is a private social meme-sharing and chat platform for invited group
          members, with optional public meme sharing.
        </p>
        <p>
          We collect only the account information you provide (display name, email, and
          profile details) to authenticate your session and display your posts and
          messages within the app.
        </p>
        <p>
          Uploaded photos and videos are stored in the group administrator&apos;s Google
          Drive. Private memes and chat messages are restricted to verified group members.
          You can delete your own posts, comments, or messages at any time.
        </p>
      </div>
    </div>
  );
}
