export interface UploadResult {
  fileId: string;
  mimeType: string;
}

/**
 * Direct browser-to-Google-Drive resumable upload with progress callback.
 * Bypasses Vercel's 4.5 MB serverless body limit for large videos & GIFs.
 */
export async function uploadFileToDrive(
  file: File,
  visibility: "public" | "private",
  onProgress?: (percent: number) => void
): Promise<UploadResult> {
  // 1. Ask Vercel API to initialize a resumable Drive upload session
  const initRes = await fetch("/api/upload/init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName: file.name || "meme-upload",
      mimeType: file.type || "application/octet-stream",
      fileSize: file.size,
    }),
  });

  if (!initRes.ok) {
    const err = (await initRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || "Could not start upload");
  }

  const { uploadUrl } = (await initRes.json()) as { uploadUrl: string };

  // 2. Upload bytes directly from browser to Google Drive with XHR for progress events
  const uploaded = await new Promise<{ id: string; mimeType?: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 95));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText) as { id: string; mimeType?: string };
          resolve(data);
        } catch {
          reject(new Error("Invalid response from Google Drive"));
        }
      } else {
        reject(new Error(`Google Drive upload failed (HTTP ${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error while uploading to Google Drive"));
    xhr.send(file);
  });

  // 3. Finalize file visibility permissions in Drive
  const finalizeRes = await fetch("/api/upload/finalize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileId: uploaded.id, visibility }),
  });

  if (!finalizeRes.ok) {
    const err = (await finalizeRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || "Failed to finalize media permissions");
  }

  onProgress?.(100);
  return {
    fileId: uploaded.id,
    mimeType: uploaded.mimeType || file.type,
  };
}
