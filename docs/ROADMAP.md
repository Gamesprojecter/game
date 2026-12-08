# Fly World implementation roadmap

## Product modules

1. Authentication and account profiles (nickname/password, bcrypt password hashes, JWT sessions, MongoDB persistence).
2. Earth experience (CesiumJS viewer, terrain/3D Tiles, time controls, map styles, weather overlays, geosearch, player movement and model rendering).
3. Multiplayer (Socket.IO presence, player transforms, chat and timed speech bubbles).
4. Contacts (friend requests, direct messages, WebRTC calls with Socket.IO signaling).
5. AI assistant (text and voice via backend, Groq integration, weather cards, Cloudflare image generation).
6. Model Lab (GLB/glTF inspection, local uploads, model metadata and stable model IDs; third-party imports only where licensing and provider access permit).
7. Endpoint Explorer (passive public metadata inspection with SSRF protections; no authentication bypass or private-network probing).
8. Deployment (Render API and web services, MongoDB Atlas, Expo/EAS builds).

## Delivery phases

- Phase 1: repository foundation, API health, authentication, profile persistence and app navigation.
- Phase 2: Earth viewer, Cesium configuration, geosearch and player controls.
- Phase 3: weather, multiplayer and chat.
- Phase 4: contacts, messaging and WebRTC calling.
- Phase 5: AI integrations and profile customization.
- Phase 6: Model Lab and Endpoint Explorer.
- Phase 7: automated checks, deployment configuration and mobile builds.

## External setup required

Live functionality depends on user-provided secrets and provider accounts. Keep secrets in local environment files or hosting environment settings; never commit real API keys. Cesium, weather, AI, database, and WebRTC behavior must be verified with real credentials and devices during integration testing.
