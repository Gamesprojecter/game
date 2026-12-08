import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import https from 'node:https';
import net from 'node:net';
import { lookup } from 'node:dns/promises';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { ModelAsset } from '../models/ModelAsset.js';
import { User } from '../models/User.js';
const router=Router();
const root=process.env.MODEL_STORAGE_PATH||path.join(process.cwd(),'storage','models');fs.mkdirSync(root,{recursive:true});
const upload=multer({storage:multer.diskStorage({destination:root,filename:(_req,_file,cb)=>cb(null,`${crypto.randomUUID()}.glb`)}),limits:{fileSize:100*1024*1024,files:1},fileFilter:(_req,file,cb)=>cb(null,path.extname(file.originalname).toLowerCase()==='.glb')});

function publicIp(ip){
 const family=net.isIP(ip);
 if(family===4){const [a,b,c]=ip.split('.').map(Number);return !(a===0||a===10||a===127||a>=224||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===100&&b>=64&&b<=127)||(a===192&&b===0)||(a===198&&(b===18||b===19))||(a===203&&b===0&&c===113));}
 if(family===6){const v=ip.toLowerCase();return !(v==='::'||v==='::1'||v.startsWith('::ffff:')||v.startsWith('fc')||v.startsWith('fd')||/^fe[89ab]/.test(v)||v.startsWith('ff')||v.startsWith('2001:db8:'));}
 return false;
}
async function resolvePublic(host){if(host==='localhost'||host.endsWith('.local')||host.endsWith('.localhost'))throw new Error('Local hosts are not allowed');const rows=await lookup(host,{all:true,verbatim:true});if(!rows.length||rows.some(x=>!publicIp(x.address)))throw new Error('Host must resolve only to public IP addresses');return rows[0];}
function downloadPinned(url,address){
 return new Promise((resolve,reject)=>{
  const req=https.request(url,{method:'GET',servername:url.hostname,headers:{'User-Agent':'FlyWorldModelImporter/1.0','Accept':'model/gltf-binary,application/octet-stream,*/*'},lookup:(_h,_o,cb)=>cb(null,address.address,address.family)},res=>{
   if([301,302,303,307,308].includes(res.statusCode||0)){res.resume();return resolve({redirect:res.headers.location,status:res.statusCode});}
   if(res.statusCode!==200){res.resume();return reject(new Error('Model host returned HTTP '+res.statusCode));}
   const chunks=[];let size=0;res.on('data',b=>{size+=b.length;if(size>100*1024*1024)req.destroy(new Error('Model exceeds 100 MB'));else chunks.push(b);});res.on('end',()=>resolve({buffer:Buffer.concat(chunks),contentType:res.headers['content-type']||''}));res.on('error',reject);
  });
  req.setTimeout(30000,()=>req.destroy(new Error('Model download timed out')));req.on('error',reject);req.end();
 });
}
async function downloadPublicGlb(input){
 let url=new URL(input);
 for(let i=0;i<=3;i++){
  if(url.protocol!=='https:'||url.username||url.password||(url.port&&url.port!=='443'))throw new Error('Use a direct public HTTPS model file URL');
  const address=await resolvePublic(url.hostname),result=await downloadPinned(url,address);
  if(result.redirect){if(i===3)throw new Error('Too many model redirects');url=new URL(result.redirect,url);continue;}
  const b=result.buffer;if(b.length<12||b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)throw new Error('URL did not return a valid binary GLB 2.0 model');
  return b;
 }
 throw new Error('Model download failed');
}

router.post('/import-url',requireAuth,async(req,res,next)=>{try{const parsed=z.object({url:z.string().url().max(2048)}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'Provide a direct public HTTPS URL to a GLB file'});const buffer=await downloadPublicGlb(parsed.data.url);const modelId=crypto.randomUUID(),fileName=modelId+'.glb';await fs.promises.writeFile(path.join(root,fileName),buffer,{flag:'wx'});try{const asset=await ModelAsset.create({owner:req.auth.sub,modelId,originalName:new URL(parsed.data.url).pathname.split('/').filter(Boolean).pop()?.slice(0,180)||'imported-model.glb',fileName,format:'glb',size:buffer.length});res.status(201).json({modelId,originalName:asset.originalName,format:asset.format,size:asset.size});}catch(e){await fs.promises.unlink(path.join(root,fileName)).catch(()=>{});throw e;}}catch(e){res.status(400).json({error:e instanceof Error?e.message:'Model import failed'});}});
router.post('/upload',requireAuth,upload.single('model'),async(req,res,next)=>{
 try{
  if(!req.file)return res.status(400).json({error:'Upload one binary .glb file (max 100 MB)'});
  const fd=await fs.promises.open(req.file.path,'r');const header=Buffer.alloc(12);await fd.read(header,0,12,0);await fd.close();
  if(header.toString('ascii',0,4)!=='glTF'||header.readUInt32LE(4)!==2||header.readUInt32LE(8)!==req.file.size){await fs.promises.unlink(req.file.path).catch(()=>{});return res.status(400).json({error:'File is not a valid GLB 2.0 binary'});}
  const modelId=crypto.randomUUID();
  const asset=await ModelAsset.create({owner:req.auth.sub,modelId,originalName:req.file.originalname.slice(0,180),fileName:req.file.filename,format:'glb',size:req.file.size});
  res.status(201).json({modelId,originalName:asset.originalName,format:asset.format,size:asset.size});
 }catch(e){if(req.file?.path)await fs.promises.unlink(req.file.path).catch(()=>{});next(e);}
});
router.get('/',requireAuth,async(req,res,next)=>{try{const rows=await ModelAsset.find({owner:req.auth.sub}).select('-fileName -owner').sort({createdAt:-1}).lean();res.json(rows);}catch(e){next(e);}});
router.get('/:modelId/share-url',requireAuth,async(req,res,next)=>{try{const asset=await ModelAsset.findOne({modelId:req.params.modelId});if(!asset)return res.status(404).json({error:'Model not found'});if(String(asset.owner)!==req.auth.sub){const owner=await User.findById(asset.owner).select('profile.modelId').lean();if(owner?.profile?.modelId!==asset.modelId)return res.status(403).json({error:'Model is not shared by its owner'});}const token=jwt.sign({sub:String(asset.owner),modelId:asset.modelId,purpose:'model-download'},config.jwtSecret,{expiresIn:'10m'});res.json({url:'/api/models/public/'+asset.modelId+'?token='+encodeURIComponent(token),expiresIn:600});}catch(e){next(e);}});
router.get('/public/:modelId',async(req,res,next)=>{try{const claims=jwt.verify(String(req.query.token||''),config.jwtSecret);if(claims.purpose!=='model-download'||claims.modelId!==req.params.modelId)return res.status(401).json({error:'Invalid model link'});const asset=await ModelAsset.findOne({owner:claims.sub,modelId:claims.modelId});if(!asset)return res.status(404).json({error:'Model not found'});res.set('Cache-Control','private,max-age=60').type('model/gltf-binary').sendFile(path.join(root,asset.fileName));}catch(e){if(e.name==='JsonWebTokenError'||e.name==='TokenExpiredError')return res.status(401).json({error:'Model link expired'});next(e);}});
router.get('/:modelId/file',requireAuth,async(req,res,next)=>{try{const parsed=z.string().uuid().safeParse(req.params.modelId);if(!parsed.success)return res.status(400).json({error:'Invalid model ID'});const asset=await ModelAsset.findOne({owner:req.auth.sub,modelId:parsed.data});if(!asset)return res.status(404).json({error:'Model not found'});res.type('model/gltf-binary').sendFile(path.join(root,asset.fileName));}catch(e){next(e);}});
router.delete('/:modelId',requireAuth,async(req,res,next)=>{try{const asset=await ModelAsset.findOneAndDelete({owner:req.auth.sub,modelId:req.params.modelId});if(!asset)return res.status(404).json({error:'Model not found'});await fs.promises.unlink(path.join(root,asset.fileName)).catch(()=>{});res.json({deleted:true});}catch(e){next(e);}});
export default router;
