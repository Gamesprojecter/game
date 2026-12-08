import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const TURN_CREDENTIALS_URL = 'https://rtc.live.cloudflare.com/v1/turn/keys';

router.get('/ice', requireAuth, async (_req, res) => {
 const keyId = process.env.TURN_KEY_ID?.trim();
 const apiToken = process.env.TURN_KEY_API_TOKEN?.trim();
 if (!keyId || !apiToken) {
  return res.status(503).json({ error: 'Cloudflare TURN is not configured' });
 }

 const configuredTtl = Number(process.env.TURN_CREDENTIAL_TTL_SECONDS || 86400);
 const ttl = Number.isInteger(configuredTtl)
  ? Math.min(Math.max(configuredTtl, 3600), 604800)
  : 86400;

 try {
  const response = await fetch(`${TURN_CREDENTIALS_URL}/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
   method: 'POST',
   headers: {
    Authorization: `Bearer ${apiToken}`,
    'Content-Type': 'application/json',
   },
   body: JSON.stringify({ ttl }),
   signal: AbortSignal.timeout(10000),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(payload?.iceServers) || payload.iceServers.length === 0) {
   console.error('Cloudflare TURN credential request failed:', response.status, payload?.errors || payload?.error || 'Invalid response');
   return res.status(502).json({ error: 'Unable to obtain TURN credentials from Cloudflare' });
  }

  res.set('Cache-Control', 'no-store, private').json({
   iceServers: payload.iceServers,
   expiresIn: ttl,
  });
 } catch (error) {
  console.error('Cloudflare TURN credential request error:', error instanceof Error ? error.message : 'Unknown error');
  return res.status(502).json({ error: 'Cloudflare TURN credentials are temporarily unavailable' });
 }
});

export default router;
