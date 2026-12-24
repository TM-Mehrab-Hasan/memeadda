#!/usr/bin/env node
/**
 * One-time helper to generate GOOGLE_REFRESH_TOKEN and create the "MemeAdda" Drive folder.
 * Usage:
 *   1. Put GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local
 *   2. Run: npm run drive:token
 *   3. Sign in with 1901049@iot.uftb.ac.bd in the browser
 *   4. Paste the printed GOOGLE_REFRESH_TOKEN and GOOGLE_DRIVE_FOLDER_ID into .env.local (and Vercel)
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = "http://localhost:3333/oauth2callback";
const SCOPE = "https://www.googleapis.com/auth/drive.file";

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error(
    "\n❌ Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET in .env.local.\n" +
      "Add them to .env.local first, then run: npm run drive:token\n"
  );
  process.exit(1);
}

const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
authUrl.searchParams.set("client_id", CLIENT_ID);
authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
authUrl.searchParams.set("response_type", "code");
authUrl.searchParams.set("scope", SCOPE);
authUrl.searchParams.set("access_type", "offline");
authUrl.searchParams.set("prompt", "consent");

console.log("\n🚀 Open this URL in your browser and sign in with your Google Drive account:\n");
console.log(authUrl.toString());
console.log("\nWaiting for Google OAuth callback on http://localhost:3333/oauth2callback ...\n");

const server = http.createServer(async (req, res) => {
  if (!req.url?.startsWith("/oauth2callback")) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  const url = new URL(req.url, "http://localhost:3333");
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  if (error || !code) {
    res.writeHead(400, { "Content-Type": "text/html" });
    res.end(`<h2>Authorization failed: ${error || "missing code"}</h2>`);
    server.close();
    process.exit(1);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        redirect_uri: REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    });

    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.refresh_token) {
      throw new Error(JSON.stringify(tokenData));
    }

    // Create a dedicated "MemeAdda" folder in Drive
    const folderRes = await fetch("https://www.googleapis.com/drive/v3/files", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "MemeAdda",
        mimeType: "application/vnd.google-apps.folder",
      }),
    });
    const folderData = await folderRes.json();

    console.log("✅ Success! Add these two lines to your .env.local and Vercel Environment Variables:\n");
    console.log(`GOOGLE_REFRESH_TOKEN=${tokenData.refresh_token}`);
    if (folderData?.id) {
      console.log(`GOOGLE_DRIVE_FOLDER_ID=${folderData.id}`);
    }
    console.log("");

    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(
      "<h2>✅ MemeAdda connected to Google Drive!</h2><p>You can close this tab and check your terminal for the tokens.</p>"
    );
  } catch (err) {
    console.error("❌ Error exchanging token:", err);
    res.writeHead(500, { "Content-Type": "text/html" });
    res.end("<h2>Failed to exchange token. Check terminal output.</h2>");
  } finally {
    server.close();
  }
});

server.listen(3333);
