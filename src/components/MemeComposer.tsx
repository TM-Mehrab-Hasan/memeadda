"use client";

import React, { useState, useRef } from "react";
import {
  Image as ImageIcon,
  Video,
  Link2,
  Lock,
  Globe,
  X,
  Upload,
  Loader2,
  Hash,
  EyeOff,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { uploadFileToDrive } from "@/lib/upload-client";
import { parseTags } from "@/lib/utils";
import type { PostVisibility } from "@/types/database";

interface OgPreview {
  og_title: string | null;
  og_description: string | null;
  og_image: string | null;
  og_site_name: string | null;
}

export function MemeComposer({ onCreated }: { onCreated: () => void }) {
  const { user, profile } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<"media" | "link">("media");
  const [caption, setCaption] = useState("");
  const [tagsRaw, setTagsRaw] = useState("");
  const [visibility, setVisibility] = useState<PostVisibility>("private");
  const [isNsfw, setIsNsfw] = useState(false);

  // Media upload state
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Link state
  const [externalUrl, setExternalUrl] = useState("");
  const [ogPreview, setOgPreview] = useState<OgPreview | null>(null);
  const [fetchingOg, setFetchingOg] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!user || !profile?.is_member) return null;

  function selectFile(selected: File | null) {
    setError("");
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (!selected) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    if (!selected.type.startsWith("image/") && !selected.type.startsWith("video/")) {
      setError("Please choose an image, GIF, or video file.");
      return;
    }
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setTab("media");
  }

  function handlePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/") || item.type.startsWith("video/")) {
        const pastedFile = item.getAsFile();
        if (pastedFile) {
          e.preventDefault();
          selectFile(pastedFile);
          return;
        }
      }
    }
  }

  async function fetchLinkPreview(urlToFetch: string) {
    const trimmed = urlToFetch.trim();
    if (!trimmed) {
      setOgPreview(null);
      return;
    }
    try {
      new URL(trimmed);
    } catch {
      return;
    }

    setFetchingOg(true);
    try {
      const res = await fetch("/api/og", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });
      if (res.ok) {
        const data = (await res.json()) as OgPreview;
        setOgPreview(data);
      }
    } finally {
      setFetchingOg(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (tab === "media" && !file) {
      setError("Pick, drag-and-drop, or paste (Ctrl+V) a photo or video first.");
      return;
    }
    if (tab === "link" && !externalUrl.trim()) {
      setError("Paste a Facebook, Instagram, YouTube, or meme link first.");
      return;
    }

    setSubmitting(true);
    setUploadProgress(0);

    try {
      const supabase = createClient();
      const tags = parseTags(tagsRaw);

      if (tab === "media" && file) {
        const mediaType = file.type.startsWith("video/") ? "video" : "image";
        const { fileId, mimeType } = await uploadFileToDrive(
          file,
          visibility,
          setUploadProgress
        );

        const { error: insertErr } = await supabase.from("posts").insert({
          author_id: user!.id,
          type: mediaType,
          visibility,
          caption: caption.trim(),
          drive_file_id: fileId,
          mime_type: mimeType,
          tags,
          is_nsfw: isNsfw,
        });

        if (insertErr) throw insertErr;
      } else {
        let preview = ogPreview;
        if (!preview) {
          const res = await fetch("/api/og", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: externalUrl.trim() }),
          });
          if (res.ok) preview = (await res.json()) as OgPreview;
        }

        const { error: insertErr } = await supabase.from("posts").insert({
          author_id: user!.id,
          type: "link",
          visibility,
          caption: caption.trim(),
          external_url: externalUrl.trim(),
          og_title: preview?.og_title || null,
          og_description: preview?.og_description || null,
          og_image: preview?.og_image || null,
          og_site_name: preview?.og_site_name || null,
          tags,
          is_nsfw: isNsfw,
        });

        if (insertErr) throw insertErr;
      }

      setCaption("");
      setTagsRaw("");
      setIsNsfw(false);
      selectFile(null);
      setExternalUrl("");
      setOgPreview(null);
      setUploadProgress(0);
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post meme");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      onPaste={handlePaste}
      className="mb-5 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 shadow-sm dark:shadow-lg"
    >
      {/* Mode Switch + Visibility & Spoiler Pills */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-900/80 p-1">
          <button
            type="button"
            onClick={() => setTab("media")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              tab === "media"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            Photo / Video
          </button>
          <button
            type="button"
            onClick={() => setTab("link")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              tab === "link"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            FB / Insta / Link
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {/* NSFW / Spoiler Blur Toggle */}
          <button
            type="button"
            onClick={() => setIsNsfw(!isNsfw)}
            title="Blur meme until clicked (great for spoilers or risky memes in public)"
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
              isNsfw
                ? "bg-rose-500/15 text-rose-600 dark:text-rose-300 ring-1 ring-rose-500/40"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <EyeOff className="h-3 w-3" />
            {isNsfw ? "Blur On" : "Spoiler"}
          </button>

          {/* Public vs Private Toggle */}
          <button
            type="button"
            onClick={() => setVisibility(visibility === "private" ? "public" : "private")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
              visibility === "private"
                ? "bg-slate-100 text-slate-700 ring-1 ring-slate-300 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-700"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
            }`}
            title="Click to switch between Group Private and Public sharing"
          >
            {visibility === "private" ? (
              <>
                <Lock className="h-3 w-3 text-indigo-500 dark:text-indigo-400" />
                Private
              </>
            ) : (
              <>
                <Globe className="h-3 w-3 text-amber-500 dark:text-amber-400" />
                Public
              </>
            )}
          </button>
        </div>
      </div>

      {/* Caption */}
      <textarea
        rows={2}
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Drop a caption... (Tip: Ctrl+V to paste a screenshot/meme directly!)"
        className="w-full resize-none rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
      />

      {/* Media Picker or Link Input */}
      {tab === "media" ? (
        <div className="mt-3">
          {!file ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) selectFile(dropped);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 py-6 text-center hover:border-indigo-500/60 hover:bg-indigo-50/40 dark:hover:bg-slate-900/70 transition"
            >
              <div className="mb-2 flex items-center gap-2 text-slate-400">
                <Upload className="h-5 w-5 text-indigo-500 dark:text-indigo-400" />
                <Video className="h-5 w-5 text-violet-500 dark:text-violet-400" />
              </div>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Click to upload, drag &amp; drop, or{" "}
                <kbd className="rounded bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 text-[10px]">
                  Ctrl+V
                </kbd>{" "}
                paste
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Photos, GIFs &amp; Videos up to 100 MB (stored directly on Google Drive)
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => selectFile(e.target.files?.[0] || null)}
              />
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-950">
              <button
                type="button"
                onClick={() => selectFile(null)}
                className="absolute right-2 top-2 z-10 rounded-full bg-slate-900/90 p-1.5 text-slate-200 hover:bg-rose-600 transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              {file.type.startsWith("video/") ? (
                <video
                  src={previewUrl || undefined}
                  controls
                  className="max-h-72 w-full object-contain"
                />
              ) : (
                <img
                  src={previewUrl || undefined}
                  alt="Preview"
                  className="max-h-72 w-full object-contain"
                />
              )}
              <div className="flex items-center justify-between bg-slate-900/90 px-3 py-1.5 text-[11px] text-slate-300">
                <span className="truncate">{file.name}</span>
                <span>{(file.size / (1024 * 1024)).toFixed(2)} MB</span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div className="flex gap-2">
            <input
              type="url"
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              onBlur={() => fetchLinkPreview(externalUrl)}
              placeholder="Paste Facebook, Instagram, YouTube, TikTok, or X link..."
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => fetchLinkPreview(externalUrl)}
              disabled={fetchingOg || !externalUrl.trim()}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
            >
              {fetchingOg ? "..." : "Preview"}
            </button>
          </div>

          {ogPreview && (
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70">
              {ogPreview.og_image && (
                <img
                  src={ogPreview.og_image}
                  alt={ogPreview.og_title || "Link preview"}
                  className="max-h-48 w-full object-cover"
                />
              )}
              <div className="p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  {ogPreview.og_site_name || "Link"}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                  {ogPreview.og_title}
                </p>
                {ogPreview.og_description && (
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {ogPreview.og_description}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Upload Progress */}
      {submitting && uploadProgress > 0 && (
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-[11px] text-indigo-600 dark:text-indigo-300">
            <span>Uploading to Google Drive...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 to-violet-400 transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="mt-2.5 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </p>
      )}

      {/* Footer: Tags + Post Button */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="relative flex-1 min-w-[160px]">
          <Hash className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="tags: office, coding, relatable"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 py-1.5 pl-7 pr-3 text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition cursor-pointer"
        >
          {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {submitting ? "Posting..." : "Post Meme"}
        </button>
      </div>
    </form>
  );
}
