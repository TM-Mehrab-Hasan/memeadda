"use client";

import React, { useState, useRef } from "react";
import {
  Image as ImageIcon,
  Link2,
  Lock,
  Globe,
  X,
  Loader2,
  Hash,
  EyeOff,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { uploadFileToDrive } from "@/lib/upload-client";
import { getInitials, parseTags } from "@/lib/utils";
import type { PostVisibility } from "@/types/database";

interface OgPreview {
  og_title: string | null;
  og_description: string | null;
  og_image: string | null;
  og_site_name: string | null;
}

export function MemeComposer({
  onCreated,
  defaultGroupId = null,
}: {
  onCreated: () => void;
  defaultGroupId?: string | null;
}) {
  const { user, profile, myGroups } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [caption, setCaption] = useState("");
  const [tagsRaw, setTagsRaw] = useState("");
  const [showTags, setShowTags] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [visibility, setVisibility] = useState<PostVisibility>(
    defaultGroupId ? "group" : "public"
  );
  const [selectedGroupId, setSelectedGroupId] = useState<string>(defaultGroupId || "");
  const [isNsfw, setIsNsfw] = useState(false);
  const [dragging, setDragging] = useState(false);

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
    setShowLinkInput(false);
    setExternalUrl("");
    setOgPreview(null);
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

    if (!file && !externalUrl.trim()) {
      setError("Attach a photo/video (click the image icon or Ctrl+V paste) or add a link.");
      return;
    }

    setSubmitting(true);
    setUploadProgress(0);

    try {
      const supabase = createClient();
      const tags = parseTags(tagsRaw);

      if (file) {
        const mediaType = file.type.startsWith("video/") ? "video" : "image";
        const { fileId, mimeType } = await uploadFileToDrive(
          file,
          visibility === "public" ? "public" : "private",
          setUploadProgress
        );

        const { error: insertErr } = await supabase.from("posts").insert({
          author_id: user!.id,
          type: mediaType,
          visibility,
          group_id: visibility === "group" && selectedGroupId ? selectedGroupId : null,
          caption: caption.trim(),
          drive_file_id: fileId,
          mime_type: mimeType,
          tags,
          is_nsfw: isNsfw,
        });

        if (insertErr) throw insertErr;
      } else if (externalUrl.trim()) {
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
          group_id: visibility === "group" && selectedGroupId ? selectedGroupId : null,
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
      setShowTags(false);
      setShowLinkInput(false);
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
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const dropped = e.dataTransfer.files?.[0];
        if (dropped) selectFile(dropped);
      }}
      className={`mb-4 rounded-2xl border bg-white dark:bg-[#11192c] p-3.5 shadow-sm dark:shadow-lg transition ${
        dragging
          ? "border-indigo-500 ring-2 ring-indigo-500/30"
          : "border-slate-200 dark:border-slate-800/80"
      }`}
    >
      {/* Top Row: Avatar + Compact Caption Input */}
      <div className="flex items-start gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white mt-0.5">
          {getInitials(profile.display_name)}
        </div>
        <textarea
          rows={2}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Drop a meme... (click the photo icon, drag & drop, or Ctrl+V paste)"
          className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
        />
      </div>

      {/* Selected Media Preview (only shown when a file is attached!) */}
      {file && (
        <div className="relative mt-2.5 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-950">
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
              className="max-h-64 w-full object-contain"
            />
          ) : (
            <img
              src={previewUrl || undefined}
              alt="Preview"
              className="max-h-64 w-full object-contain"
            />
          )}
          <div className="flex items-center justify-between bg-slate-900/90 px-3 py-1 text-[11px] text-slate-300">
            <span className="truncate">{file.name}</span>
            <span>{(file.size / (1024 * 1024)).toFixed(2)} MB</span>
          </div>
        </div>
      )}

      {/* Optional Link Input (only shown when Link icon is clicked!) */}
      {showLinkInput && (
        <div className="mt-2.5 space-y-2">
          <div className="flex gap-2">
            <input
              type="url"
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              onBlur={() => fetchLinkPreview(externalUrl)}
              placeholder="Paste Facebook, Instagram, YouTube, TikTok, or X link..."
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => fetchLinkPreview(externalUrl)}
              disabled={fetchingOg || !externalUrl.trim()}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
            >
              {fetchingOg ? "..." : "Preview"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowLinkInput(false);
                setExternalUrl("");
                setOgPreview(null);
              }}
              className="rounded-xl p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {ogPreview && (
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70">
              {ogPreview.og_image && (
                <img
                  src={ogPreview.og_image}
                  alt={ogPreview.og_title || "Link preview"}
                  className="max-h-40 w-full object-cover"
                />
              )}
              <div className="p-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  {ogPreview.og_site_name || "Link"}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                  {ogPreview.og_title}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Optional Tags Input (only shown when # icon is clicked!) */}
      {showTags && (
        <div className="relative mt-2.5">
          <Hash className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="tags: office, coding, relatable"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 py-1.5 pl-7 pr-3 text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      )}

      {/* Upload Progress */}
      {submitting && uploadProgress > 0 && (
        <div className="mt-2.5">
          <div className="mb-1 flex justify-between text-[11px] text-indigo-600 dark:text-indigo-300">
            <span>Uploading media...</span>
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
        <p className="mt-2 rounded-lg bg-rose-500/10 px-3 py-1.5 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </p>
      )}

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => selectFile(e.target.files?.[0] || null)}
      />

      {/* Compact Action Icon Toolbar */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-800/80 pt-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Upload Photo, GIF or Video"
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
              file
                ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-600/20 dark:text-indigo-300"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <ImageIcon className="h-4 w-4 text-emerald-500" />
            <span className="hidden sm:inline">Photo/Video</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !showLinkInput;
              setShowLinkInput(next);
              if (next) selectFile(null);
            }}
            title="Share Facebook, Instagram, YouTube or Web Link"
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
              showLinkInput
                ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-600/20 dark:text-indigo-300"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <Link2 className="h-4 w-4 text-sky-500" />
            <span className="hidden sm:inline">Link</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTags(!showTags)}
            title="Add #tags"
            className={`rounded-xl p-1.5 transition cursor-pointer ${
              showTags || tagsRaw
                ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-600/20 dark:text-indigo-300"
                : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            }`}
          >
            <Hash className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsNsfw(!isNsfw)}
            title={isNsfw ? "Spoiler / NSFW blur ON" : "Mark as Spoiler / NSFW"}
            className={`rounded-xl p-1.5 transition cursor-pointer ${
              isNsfw
                ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            }`}
          >
            <EyeOff className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          {!defaultGroupId && (
            <select
              value={visibility === "group" ? `group:${selectedGroupId}` : visibility}
              onChange={(e) => {
                const val = e.target.value;
                if (val.startsWith("group:")) {
                  setVisibility("group");
                  setSelectedGroupId(val.slice(6));
                } else {
                  setVisibility(val as PostVisibility);
                  setSelectedGroupId("");
                }
              }}
              aria-label="Post audience"
              className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 focus:border-indigo-500 focus:outline-none cursor-pointer"
            >
              <option value="public">🌐 Public</option>
              <option value="private">🔒 Only Me (Private)</option>
              {myGroups.map((g) => (
                <option key={g.id} value={`group:${g.id}`}>
                  👥 {g.name}
                </option>
              ))}
            </select>
          )}

          {defaultGroupId && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
              <Lock className="h-3 w-3" />
              Group Only
            </span>
          )}

          <button
            type="submit"
            disabled={submitting || (!file && !externalUrl.trim())}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition cursor-pointer"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {submitting ? "Posting..." : "Post"}
          </button>
        </div>
      </div>
    </form>
  );
}
