import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);
const tileLayers = new Set(['clouds_new', 'precipitation_new', 'pressure_new', 'temp_new', 'wind_new']);

router.get('/weather/tiles/:layer/:z/:x/:y', async (req, res) => {
  const parsed = z.object({ layer: z.enum(['clouds_new','precipitation_new','pressure_new','temp_new','wind_new']), z: z.coerce.number().int().min(0).max(18), x: z.coerce.number().int().min(0).max(262143), y: z.coerce.number().int().min(0).max(262143) }).safeParse(req.params);
  if (!parsed.success || !tileLayers.has(req.params.layer)) return res.status(400).end();
  if (!process.env.OPENWEATHER_API_KEY) return res.status(503).json({ error: 'Weather maps are not configured' });
  try {
    const { layer, z, x, y } = parsed.data;
    const url = `https://tile.openweathermap.org/map/${layer}/${z}/${x}/${y}.png?appid=${encodeURIComponent(process.env.OPENWEATHER_API_KEY)}`;
    const upstream = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!upstream.ok) return res.status(upstream.status).end();
    res.set('Content-Type', 'image/png').set('Cache-Control', 'public, max-age=300').send(Buffer.from(await upstream.arrayBuffer()));
  } catch { res.status(502).end(); }
});

router.get('/weather', async (req, res) => {
  const parsed = z.object({ lat: z.coerce.number().min(-90).max(90).optional(), lon: z.coerce.number().min(-180).max(180).optional(), q: z.string().trim().min(2).max(120).optional() }).refine((v) => (v.lat !== undefined && v.lon !== undefined) || v.q).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Provide a place name or latitude and longitude' });
  if (!process.env.OPENWEATHER_API_KEY) return res.status(503).json({ error: 'Weather service is not configured on the server' });
  const p = parsed.data;
  const query = p.q ? `q=${encodeURIComponent(p.q)}` : `lat=${p.lat}&lon=${p.lon}`;
  try {
    const response = await fetch(`https://api.openweathermap.org/data/2.5/forecast?${query}&appid=${process.env.OPENWEATHER_API_KEY}&units=metric`, { signal: AbortSignal.timeout(10000) });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.message || 'Weather provider error' });
    res.json(data);
  } catch { res.status(502).json({ error: 'Weather provider is temporarily unavailable' }); }
});

router.post('/ai/chat', async (req, res) => {
  const parsed = z.object({ messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(8000) })).min(1).max(30) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid conversation' });
  if (!process.env.GROQ_API_KEY) return res.status(503).json({ error: 'AI service is not configured on the server' });
  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', { method:'POST', headers:{Authorization:`Bearer ${process.env.GROQ_API_KEY}`,'Content-Type':'application/json'}, body:JSON.stringify({model:process.env.GROQ_MODEL||'llama-3.3-70b-versatile',messages:[{role:'system',content:'You are the Fly World assistant. Be helpful, clear, and safe.'},...parsed.data.messages],temperature:0.7,max_tokens:1200}), signal:AbortSignal.timeout(30000) });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error:data.error?.message||'AI provider error' });
    res.json({reply:data.choices?.[0]?.message?.content||''});
  } catch { res.status(502).json({error:'AI provider is temporarily unavailable'}); }
});

router.post('/ai/image', async (req,res) => {
  const parsed=z.object({prompt:z.string().trim().min(3).max(1000)}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Enter an image prompt'});
  const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
  if(!account||!token)return res.status(503).json({error:'Image generation is not configured on the server'});
  try{
    const response=await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/stabilityai/stable-diffusion-xl-base-1.0`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({prompt:parsed.data.prompt}),signal:AbortSignal.timeout(60000)});
    if(!response.ok)return res.status(response.status).json({error:'Image provider request failed'});
    const image=Buffer.from(await response.arrayBuffer());if(image.length>12*1024*1024)return res.status(502).json({error:'Generated image exceeded size limit'});
    res.json({mimeType:response.headers.get('content-type')||'image/png',data:image.toString('base64')});
  }catch{res.status(502).json({error:'Image provider is temporarily unavailable'});}
});
export default router;
