import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { createServer } from 'node:http';
import { config } from './config.js';
import authRoutes from './routes/auth.js';
import profileRoutes from './routes/profile.js';
import friendRoutes from './routes/friends.js';
import messageRoutes from './routes/messages.js';
import integrationRoutes from './routes/integrations.js';
import settingsRoutes from './routes/settings.js';
import { attachRealtime } from './realtime.js';
import explorerRoutes from './routes/explorer.js';
import modelRoutes from './routes/models.js';

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: config.clientOrigin.split(',').map((s) => s.trim()), credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 180, standardHeaders: 'draft-7', legacyHeaders: false }));
app.get('/health', (_req, res) => res.json({ ok: true, service: 'fly-world-api', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' }));
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/friends', friendRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/integrations', integrationRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/explorer', explorerRoutes);
app.use('/api/models', modelRoutes);
app.use((err, _req, res, _next) => {
  console.error(err);
  if (err?.code === 11000) return res.status(409).json({ error: 'Nickname is already taken' });
  return res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  if (config.mongoUri) await mongoose.connect(config.mongoUri);
  else if (config.nodeEnv === 'production') throw new Error('MONGODB_URI is required in production');
  const server = createServer(app);
  attachRealtime(server);
  server.listen(config.port, '0.0.0.0', () => console.log(`Fly World API listening on ${config.port}`));
}
start().catch((error) => { console.error(error); process.exit(1); });
