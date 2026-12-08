import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { ModelAsset } from '../models/ModelAsset.js';
import { User } from '../models/User.js';
const router=Router();
const root=process.env.MODEL_STORAGE_PATH||path.join(process.cwd(),'storage','models');fs.mkdirSync(root,{recursive:true});
const upload=multer({storage:multer.diskStorage({destination:root,filename:(_req,_file,cb)=>cb(null,`${crypto.randomUUID()}.glb`)}),limits:{fileSize:100*1024*1024,files:1},fileFilter:(_req,file,cb)=>cb(null,path.extname(file.originalname).toLowerCase()==='.glb')});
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
router.get('/:modelId/share-url',requireAuth,async(req,res,next)=>{try{const asset=await ModelAsset.findOne({modelId:req.params.modelId});if(!asset)return res.status(404).json({error:'Model not found'});if(String(asset.owner)!==req.auth.sub){const owner=await User.findById(asset.owner).select('profile.modelId').lean();if(owner?.profile?.modelId!==asset.modelId)return res.status(403).json({error:'Model is not shared by its owner'});}const token=jwt.sign({sub:req.auth.sub,modelId:asset.modelId,purpose:'model-download'},config.jwtSecret,{expiresIn:'10m'});res.json({url:'/api/models/public/'+asset.modelId+'?token='+encodeURIComponent(token),expiresIn:600});}catch(e){next(e);}});
router.get('/public/:modelId',async(req,res,next)=>{try{const claims=jwt.verify(String(req.query.token||''),config.jwtSecret);if(claims.purpose!=='model-download'||claims.modelId!==req.params.modelId)return res.status(401).json({error:'Invalid model link'});const asset=await ModelAsset.findOne({owner:claims.sub,modelId:claims.modelId});if(!asset)return res.status(404).json({error:'Model not found'});res.set('Cache-Control','private,max-age=60').type('model/gltf-binary').sendFile(path.join(root,asset.fileName));}catch(e){if(e.name==='JsonWebTokenError'||e.name==='TokenExpiredError')return res.status(401).json({error:'Model link expired'});next(e);}});
router.get('/:modelId/file',requireAuth,async(req,res,next)=>{try{const parsed=z.string().uuid().safeParse(req.params.modelId);if(!parsed.success)return res.status(400).json({error:'Invalid model ID'});const asset=await ModelAsset.findOne({owner:req.auth.sub,modelId:parsed.data});if(!asset)return res.status(404).json({error:'Model not found'});res.type('model/gltf-binary').sendFile(path.join(root,asset.fileName));}catch(e){next(e);}});
router.delete('/:modelId',requireAuth,async(req,res,next)=>{try{const asset=await ModelAsset.findOneAndDelete({owner:req.auth.sub,modelId:req.params.modelId});if(!asset)return res.status(404).json({error:'Model not found'});await fs.promises.unlink(path.join(root,asset.fileName)).catch(()=>{});res.json({deleted:true});}catch(e){next(e);}});
export default router;
