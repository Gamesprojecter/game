import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const cesiumPackage = require.resolve('cesium/package.json');
const cesiumSource = path.join(path.dirname(cesiumPackage), 'Build', 'Cesium');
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
