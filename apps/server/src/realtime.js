import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { User } from './models/User.js';
import { FriendRequest } from './models/Social.js';

export function attachRealtime(httpServer) {
  const io = new Server(httpServer, { cors: { origin: config.clientOrigin.split(',').map((s) => s.trim()) }, maxHttpBufferSize: 1e6 });
  const online = new Map();
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const claims = jwt.verify(token, config.jwtSecret || 'development-only-change-me');
      socket.userId = claims.sub;
      socket.nickname = claims.nickname;
      next();
    } catch { next(new Error('Unauthorized')); }
  });
  io.on('connection', async (socket) => {
    const user = await User.findById(socket.userId).select('nickname profile.avatarUrl').lean();
    if (!user) return socket.disconnect(true);
    socket.join(`user:${socket.userId}`);
    online.set(socket.userId, { id: socket.userId, nickname: user.nickname, avatarUrl: user.profile?.avatarUrl || '', socketId: socket.id, position: null });
    io.emit('presence:list', [...online.values()]);
    socket.on('player:move', async (position) => {
      if (!position || !Number.isFinite(position.lat) || !Number.isFinite(position.lon) || !Number.isFinite(position.height)) return;
      if (position.lat < -90 || position.lat > 90 || position.lon < -180 || position.lon > 180 || position.height < 0 || position.height > 100000) return;
      const current = online.get(socket.userId);
      if (!current) return;
      current.position = { lat: position.lat, lon: position.lon, height: position.height, heading: Number(position.heading) || 0, modelId: String(position.modelId || '').slice(0, 120) };
      socket.broadcast.emit('player:moved', current);
    });
    socket.on('chat:send', async ({ body } = {}) => {
      if (typeof body !== 'string' || !body.trim() || body.length > 1000) return;
      const message = { id: `${Date.now()}-${socket.id}`, userId: socket.userId, nickname: user.nickname, body: body.trim(), createdAt: new Date().toISOString(), expiresIn: body.trim().length < 60 ? 5000 : 10000 };
      io.emit('chat:message', message);
    });
    socket.on('call:signal', async ({ to, signal } = {}) => {
      if (typeof to !== 'string' || !signal || JSON.stringify(signal).length > 100000) return;
      const friendship = await FriendRequest.exists({ status: 'accepted', $or: [{ from: socket.userId, to }, { from: to, to: socket.userId }] });
      if (!friendship) return;
      io.to(`user:${to}`).emit('call:signal', { from: socket.userId, signal });
    });
    socket.on('disconnect', () => {
      online.delete(socket.userId);
      io.emit('presence:list', [...online.values()]);
    });
  });
  return io;
}
