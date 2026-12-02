# Publishing & Credentials Guide — **Resonance Loops** (`@resonanceloops`)

This guide walks through creating your channels, obtaining API credentials, and uploading your daily 4-platform videos using `npm run upload:latest`.

---

## 1. Create Your Channels (`@resonanceloops`)

1. **YouTube Shorts**
   - Sign into YouTube with a dedicated Google account → click **Create a channel**.
   - Set Name: **Resonance Loops**, Handle: `@resonanceloops`.
   - Verify your phone number in **YouTube Studio → Settings → Channel → Feature eligibility** (enables custom links & higher daily upload limits).
2. **Instagram Reels**
   - Create an Instagram account with username `@resonanceloops` (or `@resonanceloops.fm`).
   - Go to **Settings → Account type and tools → Switch to professional account** (select **Creator** or **Digital Creator**).
   - Link the Instagram account to your **Facebook Page** (required by the Meta Graph API).
3. **Facebook Page (Facebook Reels)**
   - Create a **Facebook Page** named **Resonance Loops** (`@resonanceloops`) under **Pages → Create new Page**.
   - Link your `@resonanceloops` Instagram account to this Page in **Page Settings → Linked Accounts → Instagram**.
4. **TikTok**
   - Create a TikTok account with handle `@resonanceloops`.
   - Keep it as a Personal/Creator account (Business accounts restrict some trending audio features).

---

## 2. Get API Credentials

Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

### A. YouTube Data API v3 (`googleapis`)
1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g. `resonance-loops`).
2. Navigate to **APIs & Services → Library**, search for **YouTube Data API v3**, and click **Enable**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External**, fill in App Name (`Resonance Loops`) and your email.
   - Add your Google account under **Test users** (or publish the app; note unverified apps upload videos as `private` until verified by Google).
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Authorized redirect URI: `http://127.0.0.1:3456/oauth2callback`.
   - Copy **Client ID** and **Client Secret** into `.env` as `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET`.
5. Run the included auth helper to generate your refresh token:
   ```bash
   npm run auth:youtube
   ```
   Open the printed URL, approve access, and paste the printed `YOUTUBE_REFRESH_TOKEN=...` into `.env`.

---

### B. Instagram Reels & Facebook Reels (Meta Graph API)
1. Go to [Meta for Developers](https://developers.facebook.com/) → **My Apps → Create App** → choose **Other** → **Business**.
2. Add the **Instagram** / **Instagram Graph API** product to your app.
3. In **Graph API Explorer**, select your App and generate a User Access Token with permissions:
   - `instagram_basic`
   - `instagram_content_publish`
   - `pages_show_list`
   - `pages_read_engagement`
   - `pages_manage_posts` (for Facebook Reels)
4. Exchange for a **60-day Long-Lived User Token** in the **Access Token Debugger** (click *Extend Access Token*), and save it as `IG_ACCESS_TOKEN` in `.env`.
5. Query `GET /me/accounts` in Graph API Explorer:
   - Copy your Facebook Page's `id` into `FB_PAGE_ID` and its `access_token` (a never-expiring Page Access Token when derived from a long-lived user token!) into `FB_PAGE_ACCESS_TOKEN` in `.env`.
   - Query `GET /{FB_PAGE_ID}?fields=instagram_business_account` and copy `instagram_business_account.id` into `IG_USER_ID` in `.env`.

---

### C. TikTok Content Posting API v2
1. Go to [TikTok for Developers](https://developers.tiktok.com/) → **Manage Apps → Create App**.
2. Add the **Content Posting API** product and request the `video.publish` scope (note: direct public posting requires TikTok app review; sandbox/unaudited apps can still upload as `SELF_ONLY` private drafts!).
3. Complete the OAuth2 login flow for your `@resonanceloops` account to obtain an access token, and put it in `.env` as `TIKTOK_ACCESS_TOKEN`.

---

## 3. Upload Videos

```bash
# 1. Generate today's videos for the chosen simulation
npm run generate:daily -- --simulation orbiting-rings

# 2. Dry-run check (verifies credentials & files without posting)
npm run upload:latest -- --simulation orbiting-rings --dry-run

# 3. Upload to all 3 platforms (defaults to private/draft for safety)
npm run upload:latest -- --simulation orbiting-rings

# 4. Upload publicly (or target a single platform / folder)
npm run upload:latest -- --simulation orbiting-rings --privacy public
npm run upload:latest -- --platform youtube_shorts --dir output/orbiting-rings/Day01_classic-4-ring-multiplier
```
