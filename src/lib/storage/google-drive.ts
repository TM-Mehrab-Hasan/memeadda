let cachedToken: { token: string; expiresAt: number } | null = null;

export function isGoogleDriveConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REFRESH_TOKEN &&
      process.env.GOOGLE_DRIVE_FOLDER_ID &&
      !process.env.GOOGLE_CLIENT_ID.includes("your-google")
  );
}

export async function getDriveAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.token;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Google Drive OAuth environment variables are not configured.");
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to refresh Google Drive token: ${errText}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return cachedToken.token;
}

export async function createResumableUploadSession(params: {
  fileName: string;
  mimeType: string;
  fileSize?: number;
  origin?: string | null;
}) {
  const token = await getDriveAccessToken();
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;

  const metadata: Record<string, unknown> = {
    name: params.fileName,
    mimeType: params.mimeType,
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json; charset=UTF-8",
    "X-Upload-Content-Type": params.mimeType,
  };
  if (params.fileSize && params.fileSize > 0) {
    headers["X-Upload-Content-Length"] = String(params.fileSize);
  }
  if (params.origin) {
    headers["Origin"] = params.origin;
  }

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType",
    {
      method: "POST",
      headers,
      body: JSON.stringify(metadata),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive upload init failed: ${errText}`);
  }

  const uploadUrl = res.headers.get("location");
  if (!uploadUrl) {
    throw new Error("Google Drive did not return a resumable upload URL.");
  }

  return { uploadUrl };
}

export async function setDriveFileVisibility(fileId: string, isPublic: boolean) {
  const token = await getDriveAccessToken();

  if (isPublic) {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ role: "reader", type: "anyone" }),
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to make Drive file public: ${errText}`);
    }
    return;
  }

  // Private: remove any "anyone" permission
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?fields=permissions(id,type)`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!listRes.ok) return;

  const listData = (await listRes.json()) as {
    permissions?: Array<{ id: string; type: string }>;
  };
  const publicPerms = (listData.permissions || []).filter((p) => p.type === "anyone");

  await Promise.all(
    publicPerms.map((perm) =>
      fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(perm.id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      )
    )
  );
}

export async function deleteDriveFile(fileId: string) {
  if (!isGoogleDriveConfigured()) return;
  const token = await getDriveAccessToken();
  await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function fetchDriveFileStream(fileId: string, rangeHeader?: string | null) {
  const token = await getDriveAccessToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (rangeHeader) {
    headers["Range"] = rangeHeader;
  }

  return fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers }
  );
}

export function getMediaUrl(
  fileId: string,
  visibility: "public" | "private",
  type: "image" | "video"
) {
  if (visibility === "public") {
    if (type === "image") {
      return `https://lh3.googleusercontent.com/d/${fileId}=w1400`;
    }
    return `https://drive.google.com/file/d/${fileId}/preview`;
  }
  return `/api/media/${fileId}`;
}
