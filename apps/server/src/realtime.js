import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { User } from './models/User.js';
import { FriendRequest } from './models/Social.js';

export function attachRealtime(httpServer) {
 const origins=config.clientOrigin.split(',').map(s=>s.trim()).filter(Boolean);
 const io=new Server(httpServer,{cors:{origin:origins,credentials:true},maxHttpBufferSize:1e6,connectTimeout:10000});
 const online=new Map();
 io.use((socket,next)=>{try{const token=socket.handshake.auth?.token;const claims=jwt.verify(token,config.jwtSecret);socket.userId=claims.sub;next();}catch{next(new Error('Unauthorized'));}});
 io.on('connection',async socket=>{
  try{
   const user=await User.findById(socket.userId).select('nickname profile.avatarUrl profile.modelId').lean();
   if(!user)return socket.disconnect(true);
   socket.join(`user:${socket.userId}`);
   const player={id:socket.userId,nickname:user.nickname,avatarUrl:user.profile?.avatarUrl||'',modelId:user.profile?.modelId||'',socketId:socket.id,position:null};
   online.set(socket.userId,player);
   socket.emit('presence:list',[...online.values()]);
   socket.broadcast.emit('presence:joined',player);
   socket.on('player:refresh',async()=>{try{const fresh=await User.findById(socket.userId).select('nickname profile.avatarUrl profile.modelId').lean();const current=online.get(socket.userId);if(!fresh||!current||current.socketId!==socket.id)return;current.nickname=fresh.nickname;current.avatarUrl=fresh.profile?.avatarUrl||'';current.modelId=fresh.profile?.modelId||'';io.emit('player:updated',current);}catch{}});
   socket.on('player:move',position=>{
    if(!position||!Number.isFinite(position.lat)||!Number.isFinite(position.lon)||!Number.isFinite(position.height))return;
    if(position.lat < -90||position.lat>90||position.lon < -180||position.lon>180||position.height<0||position.height>100000)return;
    const current=online.get(socket.userId);if(!current||current.socketId!==socket.id)return;
    current.position={lat:position.lat,lon:position.lon,height:position.height,heading:Number(position.heading)||0};
    socket.broadcast.emit('player:moved',current);
   });
   socket.on('chat:send',({body}={})=>{
    if(typeof body!=='string'||!body.trim()||body.length>1000)return;
    const clean=body.trim(),id=`${Date.now()}-${socket.id}`;
    io.emit('chat:message',{id,userId:socket.userId,nickname:user.nickname,body:clean,createdAt:new Date().toISOString(),expiresIn:clean.length<60?5000:10000});
   });
   socket.on('call:signal',async({to,signal}={})=>{
    if(typeof to!=='string'||!signal||JSON.stringify(signal).length>100000||!['offer','answer','candidate'].includes(signal.type))return;
    if(signal.type==='offer'&&(!signal.sdp||signal.sdp.type!=='offer'))return;
    if(signal.type==='answer'&&(!signal.sdp||signal.sdp.type!=='answer'))return;
    if(signal.type==='candidate'&&(!signal.candidate||typeof signal.candidate.candidate!=='string'))return;
    const friendship=await FriendRequest.exists({status:'accepted',$or:[{from:socket.userId,to},{from:to,to:socket.userId}]});
    if(friendship)io.to(`user:${to}`).emit('call:signal',{from:socket.userId,signal});
   });
   socket.on('disconnect',()=>{
    const current=online.get(socket.userId);
    if(current?.socketId===socket.id){online.delete(socket.userId);io.emit('presence:list',[...online.values()]);socket.broadcast.emit('presence:left',{id:socket.userId});}
   });
  }catch{socket.disconnect(true);}
 });
 return io;
}
