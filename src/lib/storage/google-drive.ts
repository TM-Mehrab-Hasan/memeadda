let cachedToken: { token: string; expiresAt: number } | null = null;
let cachedGlobalFolderId: string | null = null;
const inFlightUserFolders = new Map<string, Promise<string>>();

export function isGoogleDriveConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REFRESH_TOKEN &&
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

function escapeDriveQuery(str: string) {
  return str.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/**
 * Finds or creates the global "MemeAdda" root folder in Google Drive.
 * Uses GOOGLE_DRIVE_FOLDER_ID if configured, otherwise finds/creates "MemeAdda".
 */
export async function ensureGlobalMemeAddaFolder(): Promise<string> {
  if (process.env.GOOGLE_DRIVE_FOLDER_ID && !process.env.GOOGLE_DRIVE_FOLDER_ID.includes("your-")) {
    return process.env.GOOGLE_DRIVE_FOLDER_ID;
  }
  if (cachedGlobalFolderId) return cachedGlobalFolderId;

  const token = await getDriveAccessToken();
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.folder' and name='MemeAdda' and 'root' in parents and trashed=false"
  );

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (searchRes.ok) {
    const data = (await searchRes.json()) as { files?: Array<{ id: string }> };
    if (data.files?.[0]?.id) {
      cachedGlobalFolderId = data.files[0].id;
      return cachedGlobalFolderId;
    }
  }

  const createRes = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "MemeAdda",
      mimeType: "application/vnd.google-apps.folder",
    }),
  });

  if (!createRes.ok) {
    throw new Error(`Failed to create global MemeAdda folder: ${await createRes.text()}`);
  }

  const created = (await createRes.json()) as { id: string };
  cachedGlobalFolderId = created.id;
  return created.id;
}

/**
 * Finds or creates a user's personal subfolder inside the global "MemeAdda" folder:
 * MemeAdda/<username>
 */
export async function ensureUserDriveFolder(username: string): Promise<string> {
  const safeUsername = username.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") || "memer";

  const existingPromise = inFlightUserFolders.get(safeUsername);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    const parentId = await ensureGlobalMemeAddaFolder();
    const token = await getDriveAccessToken();

    const q = encodeURIComponent(
      `mimeType='application/vnd.google-apps.folder' and name='${escapeDriveQuery(safeUsername)}' and '${escapeDriveQuery(parentId)}' in parents and trashed=false`
    );

    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (searchRes.ok) {
      const data = (await searchRes.json()) as { files?: Array<{ id: string }> };
      if (data.files?.[0]?.id) {
        return data.files[0].id;
      }
    }

    const createRes = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: safeUsername,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId],
      }),
    });

    if (!createRes.ok) {
      throw new Error(`Failed to create user Drive folder: ${await createRes.text()}`);
    }

    const created = (await createRes.json()) as { id: string };
    return created.id;
  })();

  inFlightUserFolders.set(safeUsername, task);
  try {
    return await task;
  } finally {
    inFlightUserFolders.delete(safeUsername);
  }
}

export async function createResumableUploadSession(params: {
  fileName: string;
  mimeType: string;
  fileSize?: number;
  origin?: string | null;
  parentFolderId?: string | null;
}) {
  const token = await getDriveAccessToken();
  const folderId = params.parentFolderId || (await ensureGlobalMemeAddaFolder());

  const metadata: Record<string, unknown> = {
    name: params.fileName,
    mimeType: params.mimeType,
    parents: [folderId],
  };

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
