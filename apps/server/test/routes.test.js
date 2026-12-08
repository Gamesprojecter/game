import test from 'node:test';
import assert from 'node:assert/strict';

const routeModules = [
  '../src/routes/auth.js',
  '../src/routes/profile.js',
  '../src/routes/friends.js',
  '../src/routes/messages.js',
  '../src/routes/settings.js',
  '../src/routes/integrations.js',
  '../src/routes/calls.js',
  '../src/routes/explorer.js',
  '../src/routes/models.js',
  '../src/routes/modelBridge.js',
  '../src/routes/media.js'
];

test('all API route modules load successfully', async () => {
  for (const routePath of routeModules) {
    const module = await import(routePath);
    assert.equal(typeof module.default, 'function', routePath + ' should export an Express router');
  }
});
