import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const audioUpload = multer({ storage:multer.memoryStorage(), limits:{ fileSize:20*1024*1024, files:1 } });
const tileLayers = new Set(['clouds_new','precipitation_new','pressure_new','temp_new','wind_new']);

router.get('/weather', requireAuth, async (req,res) => {
  const parsed=z.object({lat:z.coerce.number().min(-90).max(90).optional(),lon:z.coerce.number().min(-180).max(180).optional(),q:z.string().trim().min(2).max(120).optional()}).refine(v=>(v.lat!==undefined&&v.lon!==undefined)||!!v.q).safeParse(req.query);
  if(!parsed.success)return res.status(400).json({error:'Provide a place name or latitude and longitude'});
  if(!process.env.OPENWEATHER_API_KEY)return res.status(503).json({error:'Weather service is not configured'});
  const p=parsed.data,query=p.q?`q=${encodeURIComponent(p.q)}`:`lat=${p.lat}&lon=${p.lon}`;
  try{const r=await fetch(`https://api.openweathermap.org/data/2.5/forecast?${query}&appid=${process.env.OPENWEATHER_API_KEY}&units=metric`,{signal:AbortSignal.timeout(12000)});const data=await r.json();if(!r.ok)return res.status(r.status).json({error:data.message||'Weather provider error'});res.json(data);}catch{res.status(502).json({error:'Weather provider is temporarily unavailable'});}
});
router.get('/weather/current',requireAuth,async(req,res)=>{
 const parsed=z.object({lat:z.coerce.number().min(-90).max(90).optional(),lon:z.coerce.number().min(-180).max(180).optional(),q:z.string().trim().min(2).max(120).optional()}).refine(v=>(v.lat!==undefined&&v.lon!==undefined)||!!v.q).safeParse(req.query);
 if(!parsed.success)return res.status(400).json({error:'Provide a place name or latitude and longitude'});
 if(!process.env.OPENWEATHER_API_KEY)return res.status(503).json({error:'Weather service is not configured'});
 const p=parsed.data,query=p.q?`q=${encodeURIComponent(p.q)}`:`lat=${p.lat}&lon=${p.lon}`;
 try{const r=await fetch(`https://api.openweathermap.org/data/2.5/weather?${query}&appid=${process.env.OPENWEATHER_API_KEY}&units=metric`,{signal:AbortSignal.timeout(10000)});const data=await r.json();if(!r.ok)return res.status(r.status).json({error:data.message||'Weather provider error'});res.json(data);}catch{res.status(502).json({error:'Weather provider is temporarily unavailable'});}
});
router.get('/weather/tiles/:layer/:z/:x/:y',async(req,res)=>{
 const p=z.object({layer:z.enum(['clouds_new','precipitation_new','pressure_new','temp_new','wind_new']),z:z.coerce.number().int().min(0).max(18),x:z.coerce.number().int().min(0).max(262143),y:z.coerce.number().int().min(0).max(262143)}).safeParse({...req.params,y:String(req.params.y||'').replace(/\.png$/i,'')});
 if(!p.success||!tileLayers.has(req.params.layer))return res.status(400).end();
 if(!process.env.OPENWEATHER_API_KEY)return res.status(503).json({error:'Weather maps are not configured'});
 try{const {layer,z:zoom,x,y}=p.data;const r=await fetch(`https://tile.openweathermap.org/map/${layer}/${zoom}/${x}/${y}.png?appid=${encodeURIComponent(process.env.OPENWEATHER_API_KEY)}`,{signal:AbortSignal.timeout(8000)});if(!r.ok)return res.status(r.status).end();res.set('Content-Type','image/png').set('Cache-Control','public,max-age=300').send(Buffer.from(await r.arrayBuffer()));}catch{res.status(502).end();}
});
router.use(requireAuth);
router.post('/ai/chat',async(req,res)=>{
 const p=z.object({messages:z.array(z.object({role:z.enum(['user','assistant']),content:z.string().min(1).max(8000)})).min(1).max(30)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:'Invalid conversation'});if(!process.env.GROQ_API_KEY)return res.status(503).json({error:'AI service is not configured'});
 try{const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${process.env.GROQ_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.GROQ_MODEL||'llama-3.3-70b-versatile',messages:[{role:'system',content:'You are Fly World assistant. Be helpful, clear and safe.'},...p.data.messages],temperature:.7,max_tokens:1200}),signal:AbortSignal.timeout(30000)});const d=await r.json();if(!r.ok)return res.status(r.status).json({error:d.error?.message||'AI provider error'});res.json({reply:d.choices?.[0]?.message?.content||''});}catch{res.status(502).json({error:'AI provider is temporarily unavailable'});}
});
router.post('/ai/transcribe',audioUpload.single('audio'),async(req,res)=>{
 if(!req.file)return res.status(400).json({error:'Audio file is required'});
 if(!process.env.GROQ_API_KEY)return res.status(503).json({error:'Speech recognition is not configured'});
 try{const form=new FormData();const blob=new Blob([req.file.buffer],{type:req.file.mimetype||'audio/webm'});form.append('file',blob,req.file.originalname||'speech.webm');form.append('model',process.env.GROQ_STT_MODEL||'whisper-large-v3-turbo');form.append('response_format','json');const r=await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',headers:{Authorization:`Bearer ${process.env.GROQ_API_KEY}`},body:form,signal:AbortSignal.timeout(60000)});const d=await r.json();if(!r.ok)return res.status(r.status).json({error:d.error?.message||'Transcription failed'});res.json({text:d.text||''});}catch{res.status(502).json({error:'Speech recognition is temporarily unavailable'});}
});
router.post('/ai/image',async(req,res)=>{
 const p=z.object({prompt:z.string().trim().min(3).max(1000)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:'Enter an image prompt'});
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;if(!account||!token)return res.status(503).json({error:'Image generation is not configured'});
 try{const r=await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/stabilityai/stable-diffusion-xl-base-1.0`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({prompt:p.data.prompt}),signal:AbortSignal.timeout(60000)});if(!r.ok){const d=await r.json().catch(()=>({}));return res.status(r.status).json({error:d.errors?.[0]?.message||'Image provider request failed'});}const image=Buffer.from(await r.arrayBuffer());if(image.length>12*1024*1024)return res.status(502).json({error:'Generated image exceeded size limit'});res.json({mimeType:r.headers.get('content-type')||'image/png',data:image.toString('base64')});}catch{res.status(502).json({error:'Image provider is temporarily unavailable'});}
});
export default router;
