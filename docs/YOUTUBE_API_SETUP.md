# YouTube Data API v3 Setup Guide (Optional)

**A Year of Us** works cleanly **without** a YouTube API key by using **Openverse Audio** (no-key primary search), **Wikimedia Commons** (no-key MediaWiki API), **A Year of Us Verified Originals**, and the user's local **My Audio** library.

Configure `YOUTUBE_DATA_API_KEY` only if you want in-app YouTube search results and regional YouTube most-popular music video lists.

---

## Security Design

- The key is read **only on the Node.js backend** (`process.env.YOUTUBE_DATA_API_KEY`).
- It is **never** prefixed with `VITE_`, bundled into frontend assets, hardcoded, logged, or returned in API responses.
- Outbound backend requests pass the key in the **`x-goog-api-key` HTTP header** (never in the URL query string).
- Any upstream error message is scrubbed before returning to the client so secret values can never leak.
- YouTube results remain strictly discovery previews rendered in the official visible YouTube IFrame Player (`youtube-nocookie.com`). No YouTube audio is ever scraped, extracted, downloaded, or embedded into Wrapped exports.

---

## 1. Create and Restrict a YouTube Data API v3 Key

1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Select or create a Google Cloud project for your deployment.
3. Go to **APIs & Services → Library**, search for **YouTube Data API v3**, and click **Enable**.
4. Go to **APIs & Services → Credentials → Create Credentials → API key**.
5. Immediately click **Edit API key** and apply both restrictions:
   - **API restrictions**: Select *Restrict key* → choose **YouTube Data API v3** only.
   - **Application restrictions**: Restrict to your server's outbound IP addresses (or leave unrestricted only while testing on a dynamic local connection, then restrict before production). Do **not** configure HTTP referrer restrictions for a server-side key.

---

## 2. Configure Locally

1. Copy `.env.example` to `.env` (ensure `.env` is listed in `.gitignore`).
2. Set the backend variable:

```env
YOUTUBE_DATA_API_KEY=your_restricted_server_key_here
MUSIC_CACHE_TTL_MS=900000
```

3. Restart the dev server (`npm run dev`).
4. Verify configuration safely without revealing the key:

```bash
curl -s http://localhost:3000/api/audio/providers/health | jq '{overall, youtubeConfigured, youtubeAvailabilityState, providers}'
```

Expected output when configured: `"youtubeConfigured": true`, `"youtubeAvailabilityState": "available"`.  
Expected output when unset: `"youtubeConfigured": false`, `"youtubeAvailabilityState": "not_configured"` (overall remains `"healthy"` as long as Openverse or Wikimedia Commons is available).

---

## 3. Configure on Cloud Run / Hosting Provider

- **Google Cloud Run**: Store the key in **Secret Manager**, then attach it to your service as the environment variable `YOUTUBE_DATA_API_KEY`.
- **AI Studio / Node.js Hosting**: Add `YOUTUBE_DATA_API_KEY` as a **server-side secret / environment variable** in your hosting environment settings (never as a client-side `VITE_*` variable).
- Redeploy or restart the service after updating secrets.

---

## 4. Provider States & Troubleshooting

| Availability State | Cause | Behaviour & Fix |
| :--- | :--- | :--- |
| `available` | Key is configured and YouTube Data API v3 responded successfully | Full discovery search and regional charts enabled |
| `not_configured` | `YOUTUBE_DATA_API_KEY` is unset | Non-fatal. Shows **Search directly on YouTube** button and paste-URL official visible player |
| `requires_authorization` | Invalid API key, expired key, or IP restriction mismatch (HTTP 400/401/403) | Double-check key value and server IP restrictions in Google Cloud Console |
| `disabled` | YouTube Data API v3 is not enabled for the Google Cloud project | Enable **YouTube Data API v3** under APIs & Services → Library |
| `rate_limited` | Daily quota exhausted or rate limit hit (HTTP 429 / `quotaExceeded`) | Backend cools down automatically; TTL caching reduces repeated quota usage |
| `temporarily_unavailable` | Network failure, timeout, or upstream 5xx response | Retry later; Openverse, Wikimedia Commons, and local library continue working |

---

## 5. Quota & Caching Tips

- Search requests (`search.list`) consume significantly more quota units than video lookups (`videos.list`).
- Default cache TTL is **15 minutes** (`MUSIC_CACHE_TTL_MS=900000`). Raise it in production (e.g., `1800000` for 30 minutes) if your traffic approaches the free daily quota.
- Do **not** rotate multiple API keys to circumvent quota limits.
