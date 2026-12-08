import {Router} from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {requireAuth} from '../middleware/auth.js';
import {MediaAsset} from '../models/MediaAsset.js';
import {User} from '../models/User.js';
const router=Router(),root=process.env.MEDIA_STORAGE_PATH||path.join(process.cwd(),'storage','uploads');
fs.mkdirSync(root,{recursive:true});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:15*1024*1024,files:1}});
function sniff(b){if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'image/webp';if(b.length>=6&&['GIF87a','GIF89a'].includes(b.toString('ascii',0,6)))return 'image/gif';return null;}
router.post('/upload',requireAuth,upload.single('file'),async(req,res,next)=>{
 let filePath;
 try{
  if(!req.file)return res.status(400).json({error:'Choose an image file'});
  const kind=req.body.kind;if(!['avatar','banner'].includes(kind))return res.status(400).json({error:'Media kind must be avatar or banner'});
  const mimeType=sniff(req.file.buffer);if(!mimeType)return res.status(415).json({error:'Only JPEG, PNG, WebP and GIF images are supported'});
  const mediaId=crypto.randomUUID(),fileName=mediaId+'.'+({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'}[mimeType]);filePath=path.join(root,fileName);
  await fs.promises.writeFile(filePath,req.file.buffer,{flag:'wx'});
  const asset=await MediaAsset.create({owner:req.auth.sub,mediaId,fileName,mimeType,kind,size:req.file.size});
  const publicUrl='/api/media/'+mediaId;
  const field=kind==='avatar'?'profile.avatarUrl':'profile.bannerUrl';
  const user=await User.findByIdAndUpdate(req.auth.sub,{$set:{[field]:publicUrl}},{new:true}).select('nickname profile');
  if(!user)throw new Error('User not found');
  res.status(201).json({mediaId,url:publicUrl,kind,profile:user.profile});
 }catch(e){if(filePath)await fs.promises.unlink(filePath).catch(()=>{});next(e);}
});
router.get('/:mediaId',async(req,res,next)=>{
 try{const asset=await MediaAsset.findOne({mediaId:req.params.mediaId});if(!asset)return res.status(404).end();res.set('Cache-Control','public,max-age=3600').type(asset.mimeType).sendFile(path.join(root,asset.fileName));}catch(e){next(e);}
});
router.delete('/:mediaId',requireAuth,async(req,res,next)=>{
 try{const asset=await MediaAsset.findOneAndDelete({mediaId:req.params.mediaId,owner:req.auth.sub});if(!asset)return res.status(404).json({error:'Media not found'});await fs.promises.unlink(path.join(root,asset.fileName)).catch(()=>{});const field=asset.kind==='avatar'?'profile.avatarUrl':'profile.bannerUrl';await User.updateOne({_id:req.auth.sub,[field]:'/api/media/'+asset.mediaId},{$set:{[field]:''}});res.json({deleted:true});}catch(e){next(e);}
});
export default router;
