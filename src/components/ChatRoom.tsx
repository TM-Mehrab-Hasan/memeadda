"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import {
  Send,
  Image as ImageIcon,
  Loader2,
  Trash2,
  X,
  ExternalLink,
  Reply,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { uploadFileToDrive } from "@/lib/upload-client";
import { getInitials, getPostMediaUrl, timeAgo } from "@/lib/utils";
import type { MessageWithSender } from "@/types/database";

interface ChatRoomProps {
  conversationId: string;
  title: string;
  subtitle?: string;
}

export function ChatRoom({ conversationId, title, subtitle }: ChatRoomProps) {
  const { user, profile, refreshUnreadMessages } = useAuth();
  const [messages, setMessages] = useState<MessageWithSender[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [replyTo, setReplyTo] = useState<MessageWithSender | null>(null);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(
    null
  );
  const lastTypingSentRef = useRef<number>(0);

  const loadMessages = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from("messages")
      .select(
        `*,
         sender:profiles!messages_sender_id_fkey(id, username, display_name, avatar_url),
         shared_post:posts(id, type, visibility, caption, drive_file_id, mime_type, external_url, og_title, og_image, og_site_name)`
      )
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .limit(100);

    setMessages((data as unknown as MessageWithSender[]) || []);
    setLoading(false);

    // Mark conversation as read so Messages (N) badge clears
    if (user) {
      await supabase
        .from("conversation_participants")
        .update({ last_read_at: new Date().toISOString() })
        .eq("conversation_id", conversationId)
        .eq("user_id", user.id);
      refreshUnreadMessages();
    }
  }, [conversationId, user, refreshUnreadMessages]);

  useEffect(() => {
    setLoading(true);
    setReplyTo(null);
    setTypingUsers({});
    loadMessages();

    const supabase = createClient();
    const channel = supabase
      .channel(`chat-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        async (payload) => {
          const insertedId = (payload.new as { id: string }).id;
          const { data } = await supabase
            .from("messages")
            .select(
              `*,
               sender:profiles!messages_sender_id_fkey(id, username, display_name, avatar_url),
               shared_post:posts(id, type, visibility, caption, drive_file_id, mime_type, external_url, og_title, og_image, og_site_name)`
            )
            .eq("id", insertedId)
            .single();

          if (data) {
            setMessages((prev) =>
              prev.some((m) => m.id === insertedId)
                ? prev
                : [...prev, data as unknown as MessageWithSender]
            );
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const deletedId = (payload.old as { id: string }).id;
          setMessages((prev) => prev.filter((m) => m.id !== deletedId));
        }
      )
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const p = payload as { userId?: string; name?: string };
        if (!p.userId || p.userId === user?.id) return;
        const uid = p.userId;
        setTypingUsers((prev) => ({ ...prev, [uid]: p.name || "Someone" }));
        setTimeout(() => {
          setTypingUsers((prev) => {
            const copy = { ...prev };
            delete copy[uid];
            return copy;
          });
        }, 3000);
      })
      .subscribe();

    channelRef.current = channel;

    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [conversationId, loadMessages, user?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  function notifyTyping() {
    const now = Date.now();
    if (now - lastTypingSentRef.current < 2000 || !channelRef.current || !user) return;
    lastTypingSentRef.current = now;
    channelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: {
        userId: user.id,
        name: profile?.display_name || "Someone",
      },
    });
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !profile?.is_member) return;
    if (!body.trim() && !file) return;

    setError("");
    setSending(true);
    try {
      let driveFileId: string | null = null;
      let mimeType: string | null = null;

      if (file) {
        const uploaded = await uploadFileToDrive(file, "private");
        driveFileId = uploaded.fileId;
        mimeType = uploaded.mimeType;
      }

      const supabase = createClient();
      const { data: inserted, error: sendErr } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: user.id,
          body: body.trim(),
          reply_to_id: replyTo?.id || null,
          drive_file_id: driveFileId,
          mime_type: mimeType,
        })
        .select(
          `*,
           sender:profiles!messages_sender_id_fkey(id, username, display_name, avatar_url),
           shared_post:posts(id, type, visibility, caption, drive_file_id, mime_type, external_url, og_title, og_image, og_site_name)`
        )
        .single();

      if (sendErr) throw sendErr;
      if (inserted) {
        const nextMsg = inserted as unknown as MessageWithSender;
        setMessages((prev) =>
          prev.some((m) => m.id === nextMsg.id) ? prev : [...prev, nextMsg]
        );
      }
      setBody("");
      setFile(null);
      setReplyTo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/") || item.type.startsWith("video/")) {
        const pasted = item.getAsFile();
        if (pasted) {
          e.preventDefault();
          setFile(pasted);
          return;
        }
      }
    }
  }

  async function handleDelete(messageId: string) {
    const supabase = createClient();
    await supabase.from("messages").delete().eq("id", messageId);
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  }

  const messageMap = new Map(messages.map((m) => [m.id, m]));
  const typingNames = Object.values(typingUsers);

  return (
    <div className="flex h-[calc(100vh-10rem)] lg:h-[calc(100vh-7.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] shadow-sm dark:shadow-none">
      {/* Chat Header */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 px-4 py-3">
        <div>
          <h1 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h1>
          {subtitle && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>
          )}
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
          Live
        </span>
      </div>

      {/* Messages List */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-500 dark:text-indigo-400" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
            <p className="font-medium text-slate-600 dark:text-slate-400">No messages yet.</p>
            <p className="mt-1">Say hi or paste a meme to kick off the adda!</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = msg.sender_id === user?.id;
            const repliedMsg = msg.reply_to_id ? messageMap.get(msg.reply_to_id) : null;

            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2 ${isMe ? "flex-row-reverse" : "flex-row"}`}
              >
                {!isMe && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-600/80 dark:bg-slate-700 text-[10px] font-bold text-white">
                    {getInitials(msg.sender?.display_name)}
                  </div>
                )}

                <div
                  className={`group max-w-[80%] space-y-1 ${
                    isMe ? "items-end text-right" : "items-start text-left"
                  }`}
                >
                  <div
                    className={`flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500 px-1 ${
                      isMe ? "justify-end" : "justify-start"
                    }`}
                  >
                    {!isMe && (
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {msg.sender?.display_name || "Memer"}
                      </span>
                    )}
                    <span>{timeAgo(msg.created_at)}</span>
                    <button
                      type="button"
                      onClick={() => setReplyTo(msg)}
                      className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-indigo-500 dark:text-slate-500 dark:hover:text-indigo-300 transition cursor-pointer"
                      title="Reply to message"
                    >
                      <Reply className="h-3 w-3" />
                    </button>
                    {(isMe || profile?.role === "admin") && (
                      <button
                        type="button"
                        onClick={() => handleDelete(msg.id)}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400 transition cursor-pointer"
                        title="Delete message"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <div
                    className={`inline-block rounded-2xl px-3.5 py-2 text-left text-sm ${
                      isMe
                        ? "bg-indigo-600 text-white rounded-br-sm"
                        : "bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-slate-100 rounded-bl-sm"
                    }`}
                  >
                    {/* Quoted Reply Snippet */}
                    {repliedMsg && (
                      <div
                        className={`mb-1.5 rounded-lg border-l-2 px-2.5 py-1 text-[11px] ${
                          isMe
                            ? "border-indigo-300 bg-indigo-700/50 text-indigo-100"
                            : "border-indigo-500 bg-slate-200/80 text-slate-600 dark:bg-slate-900/60 dark:text-slate-300"
                        }`}
                      >
                        <p className="font-semibold">
                          {repliedMsg.sender?.display_name || "Memer"}
                        </p>
                        <p className="truncate max-w-[220px]">
                          {repliedMsg.body || "Media / Shared Meme"}
                        </p>
                      </div>
                    )}

                    {msg.body && (
                      <p className="whitespace-pre-wrap break-words leading-relaxed">
                        {msg.body}
                      </p>
                    )}

                    {/* Direct Chat Attachment */}
                    {msg.drive_file_id && (
                      <div className={`${msg.body ? "mt-2" : ""} overflow-hidden rounded-xl bg-black/20`}>
                        {msg.mime_type?.startsWith("video/") ? (
                          <video
                            src={`/api/media/${msg.drive_file_id}`}
                            controls
                            playsInline
                            className="max-h-72 w-64 sm:w-80 rounded-xl bg-black"
                          />
                        ) : (
                          <a
                            href={`/api/media/${msg.drive_file_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block"
                          >
                            <img
                              src={`/api/media/${msg.drive_file_id}`}
                              alt="Chat attachment"
                              className="max-h-72 min-h-[120px] min-w-[180px] max-w-[280px] sm:max-w-[340px] rounded-xl object-contain bg-slate-900/40"
                            />
                          </a>
                        )}
                      </div>
                    )}

                    {/* Shared Meme Card */}
                    {msg.shared_post && (
                      <Link
                        href={`/m/${msg.shared_post.id}`}
                        className="mt-2 block overflow-hidden rounded-xl border border-black/10 dark:border-white/10 bg-white/95 dark:bg-slate-950/70 hover:border-indigo-400/50 transition"
                      >
                        {msg.shared_post.type === "image" &&
                          msg.shared_post.drive_file_id && (
                            <img
                              src={getPostMediaUrl(
                                msg.shared_post.drive_file_id,
                                msg.shared_post.visibility,
                                "image"
                              )}
                              alt="Shared meme"
                              className="max-h-48 w-full object-cover"
                            />
                          )}
                        <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                          <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                            {msg.shared_post.caption ||
                              msg.shared_post.og_title ||
                              "View Meme"}
                          </span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-indigo-500 dark:text-indigo-300" />
                        </div>
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Live Typing Indicator */}
      {typingNames.length > 0 && (
        <div className="px-4 pb-1 text-[11px] italic text-indigo-500 dark:text-indigo-300">
          {typingNames.join(", ")} {typingNames.length === 1 ? "is" : "are"} typing...
        </div>
      )}

      {/* Reply Preview + Attachment Preview + Input Bar */}
      <form
        onSubmit={handleSend}
        onPaste={handlePaste}
        className="border-t border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950/50 p-3"
      >
        {replyTo && (
          <div className="mb-2 flex items-center justify-between rounded-xl border-l-2 border-indigo-500 bg-indigo-50 dark:bg-slate-800/80 px-3 py-1.5 text-xs">
            <div className="min-w-0">
              <span className="font-semibold text-indigo-600 dark:text-indigo-300">
                Replying to {replyTo.sender?.display_name || "Memer"}:
              </span>{" "}
              <span className="truncate text-slate-600 dark:text-slate-300">
                {replyTo.body || "Media"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="ml-2 text-slate-400 hover:text-rose-500 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {file && (
          <div className="mb-2 flex items-center justify-between rounded-xl bg-slate-200/80 dark:bg-slate-800/80 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200">
            <span className="truncate">Attachment: {file.name}</span>
            <button
              type="button"
              onClick={() => setFile(null)}
              className="text-slate-500 hover:text-rose-500 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {error && <p className="mb-2 text-xs text-rose-500 dark:text-rose-400">{error}</p>}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Attach photo or video"
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-200 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-300 transition cursor-pointer"
          >
            <ImageIcon className="h-5 w-5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />

          <input
            type="text"
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              notifyTyping();
            }}
            placeholder="Message or Ctrl+V paste a meme..."
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />

          <button
            type="submit"
            disabled={sending || (!body.trim() && !file)}
            className="inline-flex items-center justify-center rounded-xl bg-indigo-600 p-2.5 text-white hover:bg-indigo-500 disabled:opacity-50 transition cursor-pointer"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
