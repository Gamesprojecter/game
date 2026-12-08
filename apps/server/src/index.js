import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { config } from './config.js';
import authRoutes from './routes/auth.js';
import profileRoutes from './routes/profile.js';

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: config.clientOrigin.split(',').map((s) => s.trim()), credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));
app.get('/health', (_req, res) => res.json({ ok: true, service: 'fly-world-api' }));
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use((err, _req, res, _next) => {
  console.error(err);
  if (err?.code === 11000) return res.status(409).json({ error: 'Nickname is already taken' });
  return res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  if (config.mongoUri) await mongoose.connect(config.mongoUri);
  else if (config.nodeEnv === 'production') throw new Error('MONGODB_URI is required in production');
  app.listen(config.port, '0.0.0.0', () => console.log(`Fly World API listening on ${config.port}`));
}
start().catch((error) => { console.error(error); process.exit(1); });
