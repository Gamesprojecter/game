import {Router} from 'express';
import express from 'express';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import yauzl from 'yauzl';
import {config} from '../config.js';
import {requireAuth,requireBridgeAuth} from '../middleware/auth.js';
import {ModelAsset} from '../models/ModelAsset.js';

const router=Router();
const modelRoot=process.env.MODEL_STORAGE_PATH||path.join(process.cwd(),'storage','models');
const tempRoot=path.join(modelRoot,'..','model-bridge-temp');
fs.mkdirSync(modelRoot,{recursive:true});
fs.mkdirSync(tempRoot,{recursive:true});
const CHUNK_SIZE=512*1024,MAX_CHUNKS=200,MAX_MODEL=100*1024*1024;

router.post('/bridge-token',requireAuth,(req,res)=>{
 const token=jwt.sign({sub:req.auth.sub,purpose:'model-bridge-upload'},config.jwtSecret,{expiresIn:'30m'});
 res.set('Cache-Control','no-store').json({token,expiresIn:1800});
});

function readGlbFromZip(zipPath){
 return new Promise((resolve,reject)=>{
  yauzl.open(zipPath,{lazyEntries:true,validateFileName:true},(openError,zip)=>{
   if(openError)return reject(openError);
   let uncompressedTotal=0,finished=false;
   const fail=error=>{if(finished)return;finished=true;zip.close();reject(error);};
   zip.on('error',fail);
   zip.on('entry',entry=>{
    const name=entry.fileName||'';
    if(name.startsWith('/')||name.split(/[\\\/]/).includes('..'))return fail(new Error('Archive contains an unsafe path'));
    uncompressedTotal+=entry.uncompressedSize||0;
    if(uncompressedTotal>200*1024*1024)return fail(new Error('Archive expands beyond the allowed size'));
    if(name.toLowerCase().endsWith('.glb')&&!name.endsWith('/')){
     if(entry.uncompressedSize>MAX_MODEL)return fail(new Error('GLB model exceeds 100 MB'));
     zip.openReadStream(entry,(streamError,stream)=>{
      if(streamError)return fail(streamError);
      const parts=[];let size=0;
      stream.on('data',chunk=>{size+=chunk.length;if(size>MAX_MODEL){stream.destroy(new Error('GLB model exceeds 100 MB'));return;}parts.push(chunk);});
      stream.on('error',fail);
      stream.on('end',()=>{if(finished)return;finished=true;zip.close();resolve(Buffer.concat(parts));});
     });
    }else zip.readEntry();
   });
   zip.on('end',()=>{if(!finished)fail(new Error('Archive does not contain a GLB model'));});
   zip.readEntry();
  });
 });
}
async function removeTemp(dir){await fs.promises.rm(dir,{recursive:true,force:true}).catch(()=>{});}
async function cleanupExpired(){try{for(const name of await fs.promises.readdir(tempRoot)){const dir=path.join(tempRoot,name);try{const meta=JSON.parse(await fs.promises.readFile(path.join(dir,'meta.json'),'utf8'));if(Date.now()-(meta.createdAt||0)>24*60*60*1000)await removeTemp(dir);}catch{const stat=await fs.promises.stat(dir).catch(()=>null);if(stat&&Date.now()-stat.mtimeMs>24*60*60*1000)await removeTemp(dir);}}}catch{}}

router.post('/import/chunks/:uploadId/:index/:total',requireBridgeAuth,express.raw({type:'application/octet-stream',limit:'512kb'}),async(req,res)=>{
 const id=zUuid(req.params.uploadId),index=Number(req.params.index),total=Number(req.params.total);
 if(!id||!Number.isInteger(index)||!Number.isInteger(total)||total<1||total>MAX_CHUNKS||index<0||index>=total||!Buffer.isBuffer(req.body)||req.body.length<1||req.body.length>CHUNK_SIZE)return res.status(400).json({error:'Invalid model archive chunk'});
 const dir=path.join(tempRoot,id),metaPath=path.join(dir,'meta.json');
 try{
  await cleanupExpired();
  await fs.promises.mkdir(dir,{recursive:true});
  let meta;
  try{meta=JSON.parse(await fs.promises.readFile(metaPath,'utf8'));}catch{
   meta={owner:req.auth.sub,total,originalName:String(req.headers['x-file-name']||'RenderHub-model.zip').slice(0,180),createdAt:Date.now()};
   await fs.promises.writeFile(metaPath,JSON.stringify(meta),{flag:'wx'});
  }
  if(meta.owner!==req.auth.sub||meta.total!==total)return res.status(403).json({error:'Upload session does not belong to this account'});
  await fs.promises.writeFile(path.join(dir,String(index)+'.part'),req.body);
  res.status(202).json({received:index,total});
 }catch(e){res.status(500).json({error:'Could not store model archive chunk'});}
});
function zUuid(value){return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value||'')?value:null;}

router.post('/import/chunks/:uploadId/complete',requireBridgeAuth,async(req,res)=>{
 const id=zUuid(req.params.uploadId);if(!id)return res.status(400).json({error:'Invalid upload ID'});
 const dir=path.join(tempRoot,id);
 try{
  const meta=JSON.parse(await fs.promises.readFile(path.join(dir,'meta.json'),'utf8'));
  if(meta.owner!==req.auth.sub)return res.status(403).json({error:'Upload session does not belong to this account'});
  const parts=[];
  let size=0;
  for(let i=0;i<meta.total;i++){const part=await fs.promises.readFile(path.join(dir,String(i)+'.part'));size+=part.length;if(size>MAX_MODEL){await removeTemp(dir);return res.status(413).json({error:'Archive exceeds 100 MB'});}parts.push(part);}
  const archive=Buffer.concat(parts);
  if(archive.length<4||archive[0]!==0x50||archive[1]!==0x4b){await removeTemp(dir);return res.status(415).json({error:'The downloaded file is not a ZIP archive'});}
  const zipPath=path.join(dir,'archive.zip');await fs.promises.writeFile(zipPath,archive);
  const glb=await readGlbFromZip(zipPath);
  if(glb.length<12||glb.toString('ascii',0,4)!=='glTF'||glb.readUInt32LE(4)!==2||glb.readUInt32LE(8)!==glb.length){await removeTemp(dir);return res.status(415).json({error:'ZIP does not contain a valid GLB 2.0 model'});}
  const modelId=crypto.randomUUID(),fileName=modelId+'.glb';
  await fs.promises.writeFile(path.join(modelRoot,fileName),glb,{flag:'wx'});
  try{
   const asset=await ModelAsset.create({owner:req.auth.sub,modelId,originalName:String(meta.originalName||'Imported model').replace(/\.zip$/i,'').slice(0,180),fileName,format:'glb',size:glb.length});
   await removeTemp(dir);
   res.status(201).json({modelId,originalName:asset.originalName,format:asset.format,size:asset.size});
  }catch(e){await fs.promises.unlink(path.join(modelRoot,fileName)).catch(()=>{});throw e;}
 }catch(e){await removeTemp(dir);res.status(400).json({error:e instanceof Error?e.message:'Could not import model archive'});}
});
export default router;
