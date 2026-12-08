# Fly World Model Lab Bridge

Chrome Manifest V3 extension for importing model archives that the signed-in user can already download through RenderHub.

## Install

1. Deploy Fly World API and web client, then confirm the Render URLs in manifest.json, flyworld.js, and popup.js.
2. Open chrome://extensions.
3. Enable Developer mode.
4. Choose Load unpacked and select tools/model-lab-bridge/extension.
5. Open Fly World Web and sign in. The extension exchanges the normal Fly World session for a short-lived, purpose-scoped bridge token.
6. Open a RenderHub model page for which your account has download permission and use RenderHub’s normal Download button.
7. Open the extension popup and choose Import latest authorized download. The popup requests host permission for the temporary CDN domain before transferring the archive.

## What is supported

- Detects a normal RenderHub /dl/<id> redirect initiated by the user.
- Uses the active browser session through the normal RenderHub download URL; it does not read, export or send browser cookies.
- Transfers the ZIP in 512 KiB chunks using a 30-minute bridge token.
- Server validates ZIP paths and size limits, streams a contained GLB entry, validates the GLB 2.0 header and creates a Model Lab asset.

## Access and format limits

The extension does not click purchase buttons, bypass subscriptions, defeat login, scrape private account data or bypass model licenses. The user must already be allowed to download the model.

The current server importer accepts archives that contain a binary .glb entry. If a marketplace archive contains only .gltf plus separate texture/buffer files, import it through a conversion workflow to GLB first. The importer deliberately does not extract arbitrary archive paths.

The extension uses the default Render URLs. For custom domains, update the host permissions and API constants, then reload the unpacked extension.
