import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const cesiumSource = require.resolve('cesium/Source/Cesium.js').replace(/Cesium\.js$/, '');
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
