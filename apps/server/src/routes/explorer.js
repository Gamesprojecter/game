import { Router } from 'express';
import { lookup } from 'node:dns/promises';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);
const privateV4 = (ip) => {
  const n = ip.split('.').map(Number);
  if (n.length !== 4 || n.some(x => !Number.isInteger(x) || x < 0 || x > 255)) return true;
  const [a,b] = n;
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && n[2] === 100) || (a === 203 && b === 0 && n[2] === 113);
};
const privateV6 = (ip) => {
  const v = ip.toLowerCase().split('%')[0];
  if (!/^[23]/.test(v) || v.startsWith('2001:db8:') || v.startsWith('2001:0:') || v.startsWith('2002:')) return true;
  return false;
};
function isPublicAddress(ip) {
  const family = net.isIP(ip);
  return family === 4 ? !privateV4(ip) : family === 6 ? !privateV6(ip) : false;
}
async function resolvePublic(hostname) {
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) throw new Error('Local network addresses are not allowed');
  const records = await lookup(hostname, { all: true, verbatim: true });
  if (!records.length || records.some(r => !isPublicAddress(r.address))) throw new Error('The host resolves to a non-public IP address');
  return records[0];
}
function requestPinned(url, address) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    const req = transport.request(url, {
      method: 'GET',
      headers: { 'User-Agent': 'FlyWorldPublicMetadataInspector/1.0', Accept: 'text/html,application/xhtml+xml,application/json;q=0.8,*/*;q=0.2' },
      servername: url.hostname,
      lookup: (_host, _options, callback) => callback(null, address.address, address.family),
    }, response => {
      const chunks = []; let size = 0;
      response.on('data', chunk => { size += chunk.length; if (size > 2 * 1024 * 1024) req.destroy(new Error('Response exceeds 2 MB limit')); else chunks.push(chunk); });
      response.on('end', () => resolve({ status: response.statusCode || 0, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.setTimeout(7000, () => req.destroy(new Error('Request timed out')));
    req.on('error', reject); req.end();
  });
}
async function safeFetch(input) {
  let url = new URL(input);
  for (let redirects = 0; redirects <= 3; redirects++) {
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Only public HTTP(S) URLs are supported');
    if (url.port && !['80','443'].includes(url.port)) throw new Error('Only standard web ports are allowed');
    const address = await resolvePublic(url.hostname);
    const response = await requestPinned(url, address);
    if ([301,302,303,307,308].includes(response.status)) {
      if (!response.headers.location) throw new Error('Redirect has no destination');
      if (redirects === 3) throw new Error('Too many redirects');
      url = new URL(response.headers.location, url);
      continue;
    }
    return { url: url.toString(), ...response };
  }
  throw new Error('Unable to retrieve public page');
}
function extractMetadata(html, finalUrl) {
  const pick = (pattern) => html.match(pattern)?.[1]?.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim().slice(0, 500) || '';
  const title = pick(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const description = pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) || pick(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const links = [...html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)].slice(0,100).map(m => {
    try { const url = new URL(m[1], finalUrl); return { text: m[2].replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,120), url: url.toString() }; } catch { return null; }
  }).filter(Boolean).filter(x => ['http:','https:'].includes(new URL(x.url).protocol));
  const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].slice(0,40).map(m => { try { return new URL(m[1], finalUrl).toString(); } catch { return null; } }).filter(Boolean).filter(s => ['http:','https:'].includes(new URL(s).protocol));
  return { title, description, links, publicScripts: scripts };
}

router.post('/inspect', async (req, res) => {
  const parsed = z.object({ url: z.string().url().max(2048) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Provide a valid public website URL' });
  try {
    const result = await safeFetch(parsed.data.url);
    const contentType = String(result.headers['content-type'] || '');
    const metadata = contentType.includes('text/html') ? extractMetadata(result.body, result.url) : {};
    const discovered = new Set();
    for (const scriptUrl of (metadata.publicScripts || []).slice(0,12)) {
      try {
        const script = await safeFetch(scriptUrl);
        const pattern = /(?:https?:\/\/[a-z0-9._-]+(?::\d+)?\/(?:api|graphql|v[0-9]+)[^\s"'<>]*)|(?:\/(?:api|graphql|v[0-9]+)\/[a-z0-9_./:{}-]*)/gi;
        for (const match of script.body.matchAll(pattern)) { discovered.add(match[0].split('?')[0].slice(0,500)); if (discovered.size >= 100) break; }
      } catch { /* Public script may be unavailable; continue with the next one. */ }
      if (discovered.size >= 100) break;
    }
    res.json({ requestedUrl: parsed.data.url, finalUrl: result.url, status: result.status, contentType, server: String(result.headers.server || '').slice(0,120), poweredBy: String(result.headers['x-powered-by'] || '').slice(0,120), metadata: { ...metadata, discoveredEndpoints: [...discovered] } });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : 'Website inspection failed' });
  }
});
export default router;
