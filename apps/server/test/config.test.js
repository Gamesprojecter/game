import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';

test('server config exposes a valid port and environment', () => {
  assert.equal(Number.isInteger(config.port), true);
  assert.equal(config.port > 0 && config.port < 65536, true);
  assert.equal(typeof config.nodeEnv, 'string');
});
