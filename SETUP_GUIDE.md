# MemeAdda — Step-by-Step Setup Guide (Supabase + Google Drive + Vercel)

Follow these 3 steps in order. Everything runs on **\$0/month free tiers**.

---

## Step 1: Supabase Setup (Database, Auth & Real-Time Chat)

1. Go to [https://supabase.com](https://supabase.com) and click **Start your project** (free).
2. Click **New Project**, name it `memeadda`, pick a strong database password, choose the closest region (e.g., **Singapore**), and click **Create new project**.
3. Wait ~1 minute for the database to boot, then open **SQL Editor** in the left sidebar → click **New query**.
4. Open the file `supabase/schema.sql` in this project, **copy the entire file**, paste it into the Supabase SQL Editor, and click **Run**.
   - This automatically creates all tables (`profiles`, `posts`, `reactions`, `comments`, `bookmarks`, `conversations`, `messages`, `group_settings`), Row Level Security (RLS) policies, Realtime chat subscriptions, and sets the default invite code to **`MEMEADDA2026`**.
5. **Quick Auth tweak (recommended for fast signups):**
   - Go to **Authentication → Providers → Email** and turn **OFF** *"Confirm email"* if you want your friends to sign up instantly without waiting for confirmation emails.
   - *(Optional)* To enable **Continue with Google**, go to **Authentication → Providers → Google**, paste your Google Client ID & Secret, and copy the Supabase Callback URL into Google Cloud Console.
6. **Get your Supabase keys:**
   - Go to **Project Settings → API** (or **Connect → App Frameworks**).
   - Copy:
     - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
     - `anon public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`

---

## Step 2: Google Drive Unlimited Storage Setup (`1901049@iot.uftb.ac.bd`)

1. Go to [https://console.cloud.google.com](https://console.cloud.google.com) (you can sign in with `1901049@iot.uftb.ac.bd` or a personal Gmail).
2. Create a new project called **MemeAdda**.
3. Go to **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.
4. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal if using the university org), fill in App name (`MemeAdda`) and your email.
   - Under **Test users**, add `1901049@iot.uftb.ac.bd`.
5. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized redirect URIs: add **`http://localhost:3333/oauth2callback`**
   - Click **Create** and copy **Client ID** and **Client Secret**.
6. Copy `.env.example` to `.env.local` in `c:\Ratul\Projects\memegroup`, paste your Supabase keys + `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`, and run:
   ```bash
   npm run drive:token
   ```
7. Open the printed URL in your browser, sign in with **`1901049@iot.uftb.ac.bd`**, and click Allow.
8. The script automatically creates a **`MemeAdda`** folder in your Google Drive and prints:
   - `GOOGLE_REFRESH_TOKEN=...`
   - `GOOGLE_DRIVE_FOLDER_ID=...`
   Paste both into `.env.local`!

---

## Step 3: Run Locally & Deploy Free to Vercel

1. **Test locally:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000), create your account, and enter the default invite code **`MEMEADDA2026`**!
   - **Bonus:** The very first member to join is **automatically promoted to Admin** (you can change the invite code anytime on `/profile`).
2. **Deploy to Vercel (Free):**
   - Push this folder to a GitHub repo.
   - Go to [https://vercel.com](https://vercel.com) → **Add New Project** → import your GitHub repo.
   - In **Environment Variables**, paste all values from `.env.local` (and set `NEXT_PUBLIC_APP_URL` to your `https://memeadda.vercel.app` URL).
   - Click **Deploy** — you're live!
