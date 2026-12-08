# Fly World — Render environment

The API reads provider credentials only on the server. Never place MongoDB, JWT, Groq, Cloudflare, OpenWeather or TURN shared secrets in Vite variables or commit them to Git.

## Render API service: `fly-world-api`

Set these in **Render → fly-world-api → Environment** (the Blueprint marks secret values as unsynced):

| Variable | Required | Purpose |
|---|---:|---|
| `MONGODB_URI` | Yes | MongoDB Atlas connection URI |
| `JWT_SECRET` | Yes | Render generates a value in the Blueprint; keep it stable across deploys |
| `CLIENT_ORIGIN` | Yes | Exact static-site origin, e.g. `https://fly-world-web.onrender.com` |
| `OPENWEATHER_API_KEY` | For weather | Forecast API and server-side weather map tile proxy |
| `GROQ_API_KEY` | For AI | Groq chat and speech transcription |
| `GROQ_MODEL` | Optional | Defaults to `llama-3.3-70b-versatile` |
| `GROQ_STT_MODEL` | Optional | Defaults to `whisper-large-v3-turbo` |
| `CLOUDFLARE_ACCOUNT_ID` | For image generation | Cloudflare account ID |
| `CLOUDFLARE_API_TOKEN` | For image generation | Cloudflare API token with Workers AI permissions |
| `TURN_URLS` | Optional | Comma-separated TURN URLs from a TURN provider |
| `TURN_SHARED_SECRET` | When TURN is enabled | TURN REST shared secret; never expose it to clients |
| `MODEL_STORAGE_PATH` | Set by Blueprint | `/var/data/models` |
| `MEDIA_STORAGE_PATH` | Set by Blueprint | `/var/data/uploads` |

The API service requires a persistent disk mounted at `/var/data`. Model files and uploaded profile images are stored there; MongoDB stores ownership and metadata. The configured disk is single-instance storage, so do not scale this service to multiple instances without moving uploads to shared object storage.

## Render static site: `fly-world-web`

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | API service URL |
| `VITE_CESIUM_ION_TOKEN` | Restricted Cesium Ion browser token for imagery, terrain and OSM buildings |

The Cesium token is delivered to the browser bundle and is **not a server secret**. Create a restricted token with only the assets/features the game needs. Do not put an unrestricted account token here.

## Mobile EAS build

Set non-secret public URLs in the EAS environment used for the build:

- `EXPO_PUBLIC_API_URL` — API service URL
- `EXPO_PUBLIC_WEB_URL` — static web app URL

The mobile Earth tab opens the same Cesium web world inside a WebView. These public URLs are configuration, not credentials.

## Local development

Copy `apps/server/.env.example` to `apps/server/.env`, set a local MongoDB URI and generate a unique JWT secret. Keep the file untracked. Configure the matching local web origin in `CLIENT_ORIGIN`.

## External service setup

- MongoDB Atlas: create a database user and allow the Render service's outbound network access according to your Atlas network policy.
- OpenWeather: enable the forecast API and tile layers on the account.
- Groq: create an API key for chat and audio transcription.
- Cloudflare: create an API token with the required Workers AI permission.
- TURN: STUN alone does not guarantee calls across restrictive NATs. For reliable calls, configure a TURN provider that supports the shared-secret REST credential scheme used by this server.

A successful Render deploy does not prove external provider credentials, billing, asset permissions, or device permissions are valid. Test each integration after configuring it.

## Model Lab Bridge

The RenderHub bridge uses a 30-minute purpose-scoped token minted from an authenticated Fly World session. It requires no RenderHub password or cookie secret in Render. Install the unpacked Chrome extension from `tools/model-lab-bridge/extension` after deploying the API and web app. For a custom Render domain, update the extension host permissions and API URL constants, then reload it. The bridge only transfers archives the user can already download and currently imports archives containing a GLB 2.0 entry.
