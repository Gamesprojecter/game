import { Router } from 'express';
import crypto from 'node:crypto';
import { requireAuth } from '../middleware/auth.js';
const router=Router();
router.get('/ice',requireAuth,(_req,res)=>{
 const urls=(process.env.TURN_URLS||'').split(',').map(x=>x.trim()).filter(Boolean);
 const iceServers=[{urls:['stun:stun.l.google.com:19302']}];
 if(urls.length){
  const secret=process.env.TURN_SHARED_SECRET;
  if(!secret)return res.status(503).json({error:'TURN server is configured without shared secret'});
  const expiry=Math.floor(Date.now()/1000)+3600,username=`${expiry}:fly-world`;
  const credential=crypto.createHmac('sha1',secret).update(username).digest('base64');
  iceServers.push({urls,username,credential});
 }
 res.set('Cache-Control','no-store').json({iceServers,expiresIn:3600});
});
export default router;
