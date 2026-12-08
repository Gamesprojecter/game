# Fly World

Fly World is a multiplayer 3D Earth exploration game with a React Native / Expo mobile shell, a CesiumJS web world, a Node.js API and MongoDB persistence.

## Implemented modules

- **Accounts:** nickname/password registration and login, bcrypt password hashes, JWT sessions.
- **Earth (web):** Cesium globe, terrain and OSM building integration, OSM imagery fallback, Cesium Ion imagery, date/time controls, coordinate/place search, WASD and touch movement, speed settings, terrain floor sampling, weather overlays.
- **Multiplayer:** authenticated Socket.IO presence, player position sync, assigned GLB model rendering, global chat with expiring bubbles.
- **Contacts:** friend requests, accepted-friend direct messages, browser WebRTC audio/video calling with authenticated signaling and optional TURN REST credentials.
- **AI:** Groq chat, Whisper transcription from mobile voice recordings, Cloudflare Workers AI image generation.
- **Weather:** OpenWeather 5-day forecast and server-side map tile proxy.
- **Profile:** MongoDB-backed profile, avatar and GIF banner upload, background color and player model assignment.
- **Model Lab:** owned GLB 2.0 upload, direct public HTTPS GLB import, persistent file storage, preview, delete, short-lived signed URLs for assigned multiplayer models, and an authorized RenderHub browser-session bridge that transfers GLB-containing ZIP downloads in chunks.
- **Website Endpoint Explorer:** passive public-page metadata and public JavaScript endpoint pattern discovery with DNS/IP validation, pinned requests, redirect checks and response limits.
- **Operations:** Render Blueprint, EAS build profiles and GitHub Actions verification.

## Repository layout

- `apps/server` — Express API, MongoDB models, Socket.IO and provider integrations.
- `apps/web` — React/Vite/Cesium game client.
- `apps/client` — Expo mobile shell; the Earth screen embeds the web world through WebView.
- `tools/model-lab` — Model Lab integration notes.
- `tools/model-lab-bridge/extension` — Chrome MV3 bridge for authorized RenderHub downloads.
- `tools/endpoint-explorer` — Endpoint Explorer integration notes.
- `docs/RENDER_ENV.md` — Render and EAS environment setup.
- `render.yaml` — Render services and persistent disk.

## Local development

Requirements: Node.js 20+, npm and a MongoDB database.

1. Copy `apps/server/.env.example` to `apps/server/.env`.
2. Set `MONGODB_URI`, a long random `JWT_SECRET`, and `CLIENT_ORIGIN=http://localhost:5173`.
3. Run `npm install` at the repository root.
4. Start the API with `npm run dev:api`.
5. Start the web client with `npm run dev --workspace apps/web`.
6. Open the Vite URL printed in the terminal.

For mobile, set `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WEB_URL` in the EAS build environment, then run Expo from `apps/client`.

## Render environment

Set provider credentials in Render Environment Variables, not in source code. The API requires `MONGODB_URI` and `JWT_SECRET`. Weather, AI, image generation and TURN credentials are needed only for their respective integrations. The web build uses a restricted public Cesium Ion token.

See [docs/RENDER_ENV.md](docs/RENDER_ENV.md) for the complete list and security notes.

## Important integration limits

- Model Lab accepts local GLB files and direct public HTTPS GLB URLs. A Sketchfab/RenderHub page URL is not itself a model file. Do not bypass marketplace login, purchase requirements or model licenses; authenticated marketplace imports need their official API or an explicitly authorized browser bridge.
- Reliable WebRTC connectivity across restrictive NATs requires a TURN provider. STUN-only operation is not guaranteed to connect every pair of networks.
- Android/iOS EAS builds, WebView camera/microphone permission prompts and real device gameplay still require device testing.
- Cesium terrain, imagery, buildings, weather maps and AI features depend on valid provider access, asset permissions and account quotas.
- Render's persistent disk is single-instance storage. Use shared object storage before scaling the API horizontally.

## Verification

GitHub Actions runs a web production build, server smoke tests and mobile TypeScript checks. Passing CI does not replace end-to-end tests with real provider credentials and physical devices.
