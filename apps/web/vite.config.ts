import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { fileURLToPath } from 'node:url';

const cesiumSource = fileURLToPath(new URL('../../node_modules/cesium/Build/Cesium/', import.meta.url));
export default defineConfig({
  plugins: [react(), viteStaticCopy({ targets: [
    { src: `${cesiumSource}Workers/**`, dest: 'cesium/Workers' },
    { src: `${cesiumSource}Assets/**`, dest: 'cesium/Assets' },
    { src: `${cesiumSource}Widgets/**`, dest: 'cesium/Widgets' },
    { src: `${cesiumSource}ThirdParty/**`, dest: 'cesium/ThirdParty' }
  ] })],
  define: { CESIUM_BASE_URL: JSON.stringify('/cesium') },
  server: { host: '0.0.0.0' },
});
